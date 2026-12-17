import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import { useContext } from "react";
import { AppSettingsProviderContext } from "@renderer/context";
import camelcaseKeys from "camelcase-keys";
import { map, forEach, sum, filter, cloneDeep } from "lodash";
import * as Diff from "diff";
import { getWordPhonetics, COMMON_WORD_PHONETICS } from "@renderer/lib/phonetics-coach";
import { getPhonemeUserId, getPhonemeAuthHeaders } from "@renderer/lib/phoneme-cloud-sync";

async function blobTo16kHzMonoWav(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  const targetSampleRate = 16000;
  const offlineCtx = new OfflineAudioContext(
    1,
    Math.ceil(audioBuffer.duration * targetSampleRate),
    targetSampleRate
  );
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);
  const renderedBuffer = await offlineCtx.startRendering();
  try {
    await audioCtx.close();
  } catch {}

  const channelData = renderedBuffer.getChannelData(0);
  const buffer = new ArrayBuffer(44 + channelData.length * 2);
  const view = new DataView(buffer);

  const writeString = (v: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      v.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + channelData.length * 2, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, channelData.length * 2, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}


const getApiBase = (): string => {
  if (typeof window === "undefined") return "https://app.sunnybridge.qzz.io";
  if (window.location.origin.includes("sunnybridge.qzz.io")) return "";
  return "https://app.sunnybridge.qzz.io";
};

const generateClientEventId = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {}
  }
  return (
    "evt_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).substring(2, 12)
  );
};

export type PronunciationArchiveSource = "dialogue" | "quote" | "correction" | "family" | "listening" | "world" | "companion";

export interface PronunciationArchiveContext {
  source: PronunciationArchiveSource;
  contextRef: string;
}

export interface PronunciationArchiveWord {
  word: string;
  accuracy: number | null;
  error_type: string;
  phonemes: Array<{
    phoneme: string;
    accuracy: number | null;
    is_target: boolean;
  }>;
}

export interface PronunciationArchivePayload {
  archiveContext: PronunciationArchiveContext;
  result?: any;
  reference?: string;
  scores?: {
    accuracy: number | null;
    fluency: number | null;
    completeness: number | null;
    prosody: number | null;
    overall: number | null;
  };
  words?: PronunciationArchiveWord[];
  raw?: any;
  measurementMode?: "full" | "sampled" | "exempt";
}

export const submitPronunciationArchive = async (
  payload: PronunciationArchivePayload
): Promise<void> => {
  try {
    const {
      archiveContext,
      result,
      reference = "",
      scores: explicitScores,
      words: explicitWords,
      raw: explicitRaw,
      measurementMode = "full",
    } = payload;
    const userId = getPhonemeUserId();
    const apiBase = getApiBase();

    let words: PronunciationArchiveWord[] = [];
    let scores = {
      accuracy: null as number | null,
      fluency: null as number | null,
      completeness: null as number | null,
      prosody: null as number | null,
      overall: null as number | null,
    };
    let raw = explicitRaw ?? result?.detailResult ?? null;

    if (explicitWords && Array.isArray(explicitWords)) {
      // 显式组装（如 E2-A 词级 STT 提交）
      words = explicitWords;
      if (explicitScores) {
        scores = { ...scores, ...explicitScores };
      }
    } else if (result) {
      // Azure 声学评测结果解析
      const detailResult = result.detailResult as any;
      const rawWords = detailResult?.Words || detailResult?.words || [];

      if (rawWords.length > 0) {
        words = rawWords.map((w: any) => {
          const wordText = w.Word ?? w.word ?? "";
          const rawAccuracy =
            w.PronunciationAssessment?.AccuracyScore ??
            w.AccuracyScore ??
            w.accuracyScore ??
            null;
          const accuracy =
            rawAccuracy !== null && !isNaN(Number(rawAccuracy))
              ? Number(rawAccuracy)
              : null;
          const errorType =
            w.PronunciationAssessment?.ErrorType ??
            w.ErrorType ??
            w.errorType ??
            "None";

          const rawPhonemes = w.Phonemes ?? w.phonemes ?? [];
          const phonemes = rawPhonemes.map((p: any) => {
            const phonemeText = p.Phoneme ?? p.phoneme ?? "";
            const rawPAccuracy =
              p.PronunciationAssessment?.AccuracyScore ??
              p.AccuracyScore ??
              p.accuracyScore ??
              null;
            const pAccuracy =
              rawPAccuracy !== null && !isNaN(Number(rawPAccuracy))
                ? Number(rawPAccuracy)
                : null;
            return {
              phoneme: phonemeText,
              accuracy: pAccuracy,
              is_target: true,
            };
          });

          return {
            word: wordText,
            accuracy,
            error_type: errorType,
            phonemes,
          };
        });
      } else {
        // 降级保护：若只有总分无词级/音素明细，按 E2-A 方式降级入档整词，不编造音素
        const refWords = (reference || "").split(/\s+/).filter(Boolean);
        words = refWords.map((w): PronunciationArchiveWord => ({
          word: w,
          accuracy: null,
          error_type: "None",
          phonemes: [],
        }));
      }

      scores = {
        accuracy:
          typeof result.accuracyScore === "number" ? result.accuracyScore : null,
        fluency:
          typeof result.fluencyScore === "number" ? result.fluencyScore : null,
        completeness:
          typeof result.completenessScore === "number"
            ? result.completenessScore
            : null,
        prosody:
          typeof result.prosodyScore === "number" ? result.prosodyScore : null,
        overall:
          typeof result.pronunciationScore === "number"
            ? result.pronunciationScore
            : null,
      };
    }

    const bodyData = {
      user_id: userId,
      client_event_id: generateClientEventId(),
      ts_ms: Date.now(),
      source: archiveContext.source,
      context_ref: archiveContext.contextRef,
      ref_text: reference,
      measurement_mode: measurementMode || "full",
      scores,
      words,
      raw,
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...getPhonemeAuthHeaders(userId),
    };

    await fetch(`${apiBase}/api/v1/pronunciation/assessments`, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyData),
    });
  } catch {
    // 提交失败完全静默：不 toast、不影响出分与页面流程、不重试
  }
};

const THIRTY_SECONDS = 30 * 1000;
// 少儿心理激励评分平滑函数 (M3.1: 将严苛的声学模型得分平滑映射至激励区间)
export const calibrateScore = (raw: number | string): number => {
  if (typeof raw === "boolean" || raw === null || raw === undefined || raw === "") {
    return 0;
  }
  const num = typeof raw === "number" ? raw : Number(raw);
  if (isNaN(num) || num <= 0) return 0;
  return Math.min(99, Math.round(num * 0.85 + 20));
};

const calibrateScoreOrNull = (v: unknown): number | null => {
  if (typeof v === "number" && !isNaN(v)) {
    return calibrateScore(v);
  }
  return null;
};

export const usePronunciationAssessments = () => {
  const { webApi, EnjoyApp } = useContext(AppSettingsProviderContext);

  const createAssessment = async (params: {
    language: string;
    recording: RecordingType;
    reference?: string;
    targetId?: string;
    targetType?: string;
    archiveContext?: PronunciationArchiveContext;
    quotaExempt?: boolean;
  }) => {
    let { recording, targetId, targetType } = params;
    if (targetId && targetType && !recording) {
      recording = await EnjoyApp.recordings.findOne({ targetId });
    }

    if (EnjoyApp.recordings?.sync && recording?.id) {
      try {
        await EnjoyApp.recordings.sync(recording.id);
      } catch (e) {
        console.warn("sync recording warning:", e);
      }
    }

    targetId = recording.id;
    targetType = "Recording";
    const { language, reference = recording.referenceText || "" } = params;

    let blob: Blob | null = null;
    if ((recording as any)?._rawBlob) {
      blob = (recording as any)._rawBlob;
    } else if (recording.blob?.arrayBuffer) {
      blob = new Blob([recording.blob.arrayBuffer], {
        type: recording.blob.type || "audio/webm",
      });
    } else if (recording.src) {
      try {
        const url = EnjoyApp.echogarden?.transcode
          ? await EnjoyApp.echogarden.transcode(recording.src)
          : recording.src;
        if (url && typeof url === "string") {
          blob = await (await fetch(url)).blob();
        }
      } catch (e) {
        console.warn("fetch recording src warning:", e);
      }
    }

    if (blob) {
      try {
        blob = await blobTo16kHzMonoWav(blob);
      } catch (e) {
        console.warn("blobTo16kHzMonoWav failed, fallback to original blob:", e);
      }
    }

    const userId = getPhonemeUserId();
    let tokenInfo: any = null;
    try {
      const resp = await fetch("/api/speech/tokens", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getPhonemeAuthHeaders(userId),
        },
        body: JSON.stringify({
          purpose: "pronunciation_assessment",
          targetId,
          targetType,
          measurement_gate: true,
          measurement_exempt: params.quotaExempt === true,
          user_id: userId,
        }),
      });
      if (resp.ok) {
        tokenInfo = await resp.json();
      }
    } catch (e) {
      console.warn("Direct fetch /api/speech/tokens warning:", e);
    }

    if (
      tokenInfo?.measurementMode !== "quota" &&
      !tokenInfo?.token &&
      webApi?.generateSpeechToken
    ) {
      try {
        tokenInfo = await webApi.generateSpeechToken({
          purpose: "pronunciation_assessment",
          targetId,
          targetType,
        });
      } catch (e) {
        console.warn("generateSpeechToken failed:", e);
      }
    }

    const measurementMode: "full" | "sampled" | "quota" | "exempt" =
      tokenInfo?.measurementMode === "quota"
        ? "quota"
        : tokenInfo?.measurementMode === "sampled"
        ? "sampled"
        : tokenInfo?.measurementMode === "exempt"
        ? "exempt"
        : "full";

    if (measurementMode === "quota") {
      const err = new Error("今日深度评测次数已用完，语调与词级反馈照常可用");
      (err as any).code = "measurement_quota";
      throw err;
    }

    let result = null;
    if (tokenInfo?.token && tokenInfo?.region && blob) {
      try {
        if (recording.duration < THIRTY_SECONDS) {
          result = await assess(
            {
              blob,
              language,
              reference,
            },
            { token: tokenInfo.token, region: tokenInfo.region }
          );
        } else {
          result = await continousAssess(
            {
              blob,
              language,
              reference,
            },
            { token: tokenInfo.token, region: tokenInfo.region }
          );
        }
      } catch (e) {
        console.warn("Azure speech assessment failed, falling back to AI evaluation:", e);
      } finally {
        // 评测完成（或出错）后，及时归还并发槽位，让排队的下一位小朋友无缝进入
        if (tokenInfo?.slotId) {
          fetch("/api/speech/release-slot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slotId: tokenInfo.slotId }),
          }).catch(() => {});
        }
      }
    }



    if (result && result.detailResult) {
      console.log("assess result: ", result);
      const resultJson = camelcaseKeys(
        JSON.parse(JSON.stringify(result.detailResult)),
        {
          deep: true,
        }
      );
      resultJson.tokenId = tokenInfo?.id;
      resultJson.duration = recording?.duration;
      resultJson.evaluationSource = "azure";
      resultJson.measurementMode = measurementMode;

      // 工单 B：真实 Azure 评测结果摄入发音档案（fire-and-forget，静默失败；保持使用原始 result）
      if (params.archiveContext) {
        submitPronunciationArchive({
          archiveContext: params.archiveContext,
          result,
          reference,
          measurementMode,
        }).catch(() => {});
      }

      // 展示分一律校准分；若评分缺失或非数字则落 null，避免缺失变 0
      if (resultJson.pronunciationAssessment) {
        const pa = resultJson.pronunciationAssessment;
        if ("accuracyScore" in pa) pa.accuracyScore = calibrateScoreOrNull(pa.accuracyScore);
        if ("completenessScore" in pa) pa.completenessScore = calibrateScoreOrNull(pa.completenessScore);
        if ("fluencyScore" in pa) pa.fluencyScore = calibrateScoreOrNull(pa.fluencyScore);
        if ("prosodyScore" in pa) pa.prosodyScore = calibrateScoreOrNull(pa.prosodyScore);
        if ("pronScore" in pa) pa.pronScore = calibrateScoreOrNull(pa.pronScore);
      }
      if (Array.isArray(resultJson.words)) {
        resultJson.words = resultJson.words.map((w: any) => {
          if (w?.pronunciationAssessment && "accuracyScore" in w.pronunciationAssessment) {
            w.pronunciationAssessment.accuracyScore = calibrateScoreOrNull(
              w.pronunciationAssessment.accuracyScore
            );
          }
          if (Array.isArray(w?.phonemes)) {
            w.phonemes = w.phonemes.map((p: any) => {
              if (p?.pronunciationAssessment && "accuracyScore" in p.pronunciationAssessment) {
                p.pronunciationAssessment.accuracyScore = calibrateScoreOrNull(
                  p.pronunciationAssessment.accuracyScore
                );
              }
              return p;
            });
          }
          if (Array.isArray(w?.syllables)) {
            w.syllables = w.syllables.map((s: any) => {
              if (s?.pronunciationAssessment && "accuracyScore" in s.pronunciationAssessment) {
                s.pronunciationAssessment.accuracyScore = calibrateScoreOrNull(
                  s.pronunciationAssessment.accuracyScore
                );
              }
              return s;
            });
          }
          return w;
        });
      }

      return EnjoyApp.pronunciationAssessments.create({
        targetId: recording.id,
        targetType: "Recording",
        referenceText: reference,
        recordingSrc: recording.src || "",
        target: recording,
        pronunciationScore: calibrateScoreOrNull(result.pronunciationScore) as any,
        accuracyScore: calibrateScoreOrNull(result.accuracyScore) as any,
        completenessScore: calibrateScoreOrNull(result.completenessScore) as any,
        fluencyScore: calibrateScoreOrNull(result.fluencyScore) as any,
        prosodyScore: calibrateScoreOrNull(result.prosodyScore) as any,
        grammarScore: result.contentAssessmentResult?.grammarScore,
        vocabularyScore: result.contentAssessmentResult?.vocabularyScore,
        topicScore: result.contentAssessmentResult?.topicScore,
        result: resultJson,
        language: params.language || recording.language,
      });
    }

    // Fallback: server-side Azure assessment with audio (never fabricate scores)
    if (!blob) {
      const err = new Error("本次没有出分，录音还在，可以再试一次");
      (err as any).code = "assessment_unavailable";
      throw err;
    }
    try {
      const buf = await blob.arrayBuffer();
      let binary = "";
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const evalResp = await fetch("/api/pronunciation/evaluate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getPhonemeAuthHeaders(userId),
        },
        body: JSON.stringify({
          audio_base64: btoa(binary),
          reference_text: reference,
          sentence: reference,
          source: "web",
          user_id: userId,
          measurement_exempt: params.quotaExempt === true,
          idempotency_key: `web-fallback-${recording.id}-${recording?.duration || 0}`,
        }),
      });
      const evalData = await evalResp.json().catch((): any => null);
      const data = evalData?.data || evalData;
      const overall = data?.overall ?? data?.overallScore;
      if (!evalResp.ok || typeof overall !== "number") {
        const err = new Error("本次没有出分，录音还在，可以再试一次");
        (err as any).code = "assessment_unavailable";
        throw err;
      }
      const scores = data.scores || {};
      const accuracyScore = scores.accuracy ?? data.accuracyScore ?? null;
      const fluencyScore = scores.fluency ?? data.fluencyScore ?? null;
      const completenessScore = scores.completeness ?? data.integrityScore ?? null;
      const prosodyScore = scores.prosody ?? data.prosodyScore ?? null;
      const rawWords = data.word_results || data.words || [];
      const wordItems: any[] = rawWords.map((w: any): any => ({
        word: w.word,
        pronunciationAssessment: {
          accuracyScore: calibrateScoreOrNull(w.accuracy ?? w.pronunciationAssessment?.accuracyScore),
          errorType: w.error_type || w.errorType || w.pronunciationAssessment?.errorType || "None",
        },
        phonemes: (w.phonemes || []).map((ph: any) => ({
          phoneme: ph.phoneme,
          pronunciationAssessment: {
            accuracyScore: calibrateScoreOrNull(ph.accuracy ?? ph.pronunciationAssessment?.accuracyScore),
          },
        })),
      }));
      const fallbackResultJson = {
        evaluationSource: "azure-server-fallback",
        recognitionStatus: "Success",
        offset: 0,
        duration: recording?.duration || 3000,
        display: reference,
        measurementMode: data.measurement_mode || measurementMode,
        pronunciationAssessment: {
          pronScore: calibrateScoreOrNull(overall),
          accuracyScore: calibrateScoreOrNull(accuracyScore),
          fluencyScore: calibrateScoreOrNull(fluencyScore),
          completenessScore: calibrateScoreOrNull(completenessScore),
          prosodyScore: calibrateScoreOrNull(prosodyScore),
        },
        words: wordItems,
      };
      return EnjoyApp.pronunciationAssessments.create({
        targetId: recording.id,
        targetType: "Recording",
        referenceText: reference,
        recordingSrc: recording.src || "",
        target: recording,
        pronunciationScore: calibrateScoreOrNull(overall) as any,
        accuracyScore: calibrateScoreOrNull(accuracyScore) as any,
        completenessScore: calibrateScoreOrNull(completenessScore) as any,
        fluencyScore: calibrateScoreOrNull(fluencyScore) as any,
        prosodyScore: calibrateScoreOrNull(prosodyScore) as any,
        result: fallbackResultJson,
        language: params.language || recording.language,
      });
    } catch (fallbackErr: any) {
      if (fallbackErr?.code === "assessment_unavailable") throw fallbackErr;
      console.error("Server pronunciation evaluation failed:", fallbackErr);
      const err = new Error("本次没有出分，录音还在，可以再试一次");
      (err as any).code = "assessment_unavailable";
      throw err;
    }
  };

  const assess = async (
    params: {
      blob: Blob;
      language: string;
      reference?: string;
    },
    options: {
      token: string;
      region: string;
    }
  ): Promise<sdk.PronunciationAssessmentResult> => {
    const { blob, language, reference } = params;
    const { token, region } = options;
    const config = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    const audioConfig = sdk.AudioConfig.fromWavFileInput(
      new File([blob], "audio.wav")
    );

    const pronunciationAssessmentConfig = new sdk.PronunciationAssessmentConfig(
      reference,
      sdk.PronunciationAssessmentGradingSystem.HundredMark,
      sdk.PronunciationAssessmentGranularity.Phoneme,
      true
    );
    pronunciationAssessmentConfig.phonemeAlphabet = "IPA";
    pronunciationAssessmentConfig.enableProsodyAssessment = true;

    // setting the recognition language
    config.speechRecognitionLanguage = language;

    // create the speech recognizer.
    const reco = new sdk.SpeechRecognizer(config, audioConfig);
    pronunciationAssessmentConfig.applyTo(reco);

    return new Promise((resolve, reject) => {
      reco.recognizeOnceAsync((result) => {
        reco.close();

        switch (result.reason) {
          case sdk.ResultReason.RecognizedSpeech:
            const pronunciationResult =
              sdk.PronunciationAssessmentResult.fromResult(result);
            console.debug(
              "Received pronunciation assessment result.",
              pronunciationResult.detailResult
            );
            resolve(pronunciationResult);
            break;
          case sdk.ResultReason.NoMatch:
            reject(new Error("No speech could be recognized."));
            break;
          case sdk.ResultReason.Canceled:
            const cancellationDetails =
              sdk.CancellationDetails.fromResult(result);
            console.debug(
              "CANCELED: Reason=" +
                cancellationDetails.reason +
                " ErrorDetails=" +
                cancellationDetails.errorDetails
            );
            reject(new Error(cancellationDetails.errorDetails));
            break;
          default:
            reject(result);
        }
      });
    });
  };

  const continousAssess = async (
    params: {
      blob: Blob;
      language: string;
      reference?: string;
    },
    options: {
      token: string;
      region: string;
    }
  ): Promise<sdk.PronunciationAssessmentResult> => {
    const { blob, language, reference } = params;
    const { token, region } = options;
    const config = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    const audioConfig = sdk.AudioConfig.fromWavFileInput(
      new File([blob], "audio.wav")
    );

    const pronunciationAssessmentConfig = new sdk.PronunciationAssessmentConfig(
      reference,
      sdk.PronunciationAssessmentGradingSystem.HundredMark,
      sdk.PronunciationAssessmentGranularity.Phoneme,
      true
    );
    pronunciationAssessmentConfig.phonemeAlphabet = "IPA";
    pronunciationAssessmentConfig.enableProsodyAssessment = true;

    // setting the recognition language
    config.speechRecognitionLanguage = language;

    // create the speech recognizer.
    const reco = new sdk.SpeechRecognizer(config, audioConfig);
    pronunciationAssessmentConfig.applyTo(reco);

    return new Promise((resolve, reject) => {
      const pronunciationResults: sdk.PronunciationAssessmentResult[] = [];

      // The event recognizing signals that an intermediate recognition result is received.
      // You will receive one or more recognizing events as a speech phrase is recognized, with each containing
      // more recognized speech. The event will contain the text for the recognition since the last phrase was recognized.
      reco.recognizing = function (s, e) {
        const str =
          "(recognizing) Reason: " +
          sdk.ResultReason[e.result.reason] +
          " Text: " +
          e.result.text;
        console.log(str);
      };

      // The event recognized signals that a final recognition result is received.
      // This is the final event that a phrase has been recognized.
      // For continuous recognition, you will get one recognized event for each phrase recognized.
      reco.recognized = function (s, e) {
        console.log("pronunciation assessment for: ", e.result.text);
        const pronunciation_result =
          sdk.PronunciationAssessmentResult.fromResult(e.result);
        pronunciationResults.push(pronunciation_result);
        console.log("pronunciation result: ", pronunciation_result);
      };

      // The event signals that the service has stopped processing speech.
      // https://docs.microsoft.com/javascript/api/microsoft-cognitiveservices-speech-sdk/speechrecognitioncanceledeventargs?view=azure-node-latest
      // This can happen for two broad classes of reasons.
      // 1. An error is encountered.
      //    In this case the .errorDetails property will contain a textual representation of the error.
      // 2. Speech was detected to have ended.
      //    This can be caused by the end of the specified file being reached, or ~20 seconds of silence from a microphone input.
      reco.canceled = function (s, e) {
        if (e.reason === sdk.CancellationReason.Error) {
          const str =
            "(cancel) Reason: " +
            sdk.CancellationReason[e.reason] +
            ": " +
            e.errorDetails;
          console.error(str);
          reject(new Error(e.errorDetails));
        }
        reco.stopContinuousRecognitionAsync();
      };

      // Signals that a new session has started with the speech service
      reco.sessionStarted = function (s, e) {};

      // Signals the end of a session with the speech service.
      reco.sessionStopped = function (s, e) {
        reco.stopContinuousRecognitionAsync();
        reco.close();
        const mergedDetailResult = mergePronunciationResults();
        console.log("Merged detail result:", mergedDetailResult);
        const result = {
          pronunciationScore:
            mergedDetailResult.PronunciationAssessment.PronScore,
          accuracyScore:
            mergedDetailResult.PronunciationAssessment.AccuracyScore,
          completenessScore:
            mergedDetailResult.PronunciationAssessment.CompletenessScore,
          fluencyScore: mergedDetailResult.PronunciationAssessment.FluencyScore,
          prosodyScore: mergedDetailResult.PronunciationAssessment.ProsodyScore,
          detailResult: mergedDetailResult,
          contentAssessmentResult: mergedDetailResult.ContentAssessmentResult,
        };
        resolve(result as sdk.PronunciationAssessmentResult);
      };

      const mergePronunciationResults = () => {
        const detailResults = pronunciationResults.map((result) =>
          JSON.parse(JSON.stringify(result.detailResult))
        );

        const mergedDetailResult = detailResults.reduce(
          (acc, curr) => {
            acc.Confidence += curr.Confidence;
            acc.Display += " " + curr.Display;
            acc.ITN += " " + curr.ITN;
            acc.Lexical += " " + curr.Lexical;
            acc.MaskedITN += " " + curr.MaskedITN;
            acc.Words.push(...curr.Words);
            acc.PronunciationAssessment.AccuracyScore +=
              curr.PronunciationAssessment.AccuracyScore;
            acc.PronunciationAssessment.CompletenessScore +=
              curr.PronunciationAssessment.CompletenessScore;
            acc.PronunciationAssessment.FluencyScore +=
              curr.PronunciationAssessment.FluencyScore;
            acc.PronunciationAssessment.ProsodyScore +=
              curr.PronunciationAssessment?.ProsodyScore ?? 0;
            acc.PronunciationAssessment.PronScore +=
              curr.PronunciationAssessment?.PronScore ?? 0;

            acc.ContentAssessmentResult.GrammarScore +=
              curr.ContentAssessmentResult?.GrammarScore ?? 0;
            acc.ContentAssessmentResult.VocabularyScore +=
              curr.ContentAssessmentResult?.VocabularyScore ?? 0;
            acc.ContentAssessmentResult.TopicScore +=
              curr.ContentAssessmentResult?.TopicScore ?? 0;

            return acc;
          },
          {
            Confidence: 0,
            Display: "",
            ITN: "",
            Lexical: "",
            MaskedITN: "",
            Words: [],
            PronunciationAssessment: {
              AccuracyScore: 0,
              CompletenessScore: 0,
              FluencyScore: 0,
              ProsodyScore: 0,
              PronScore: 0,
            },
            ContentAssessmentResult: {
              GrammarScore: 0,
              VocabularyScore: 0,
              TopicScore: 0,
            },
          }
        );

        const count = pronunciationResults.length || 1;
        const hasProsody = detailResults.some(
          (curr) =>
            typeof curr.PronunciationAssessment?.ProsodyScore === "number" &&
            !isNaN(curr.PronunciationAssessment.ProsodyScore)
        );

        mergedDetailResult.PronunciationAssessment.AccuracyScore = Number(
          (mergedDetailResult.PronunciationAssessment.AccuracyScore / count).toFixed(2)
        );
        mergedDetailResult.PronunciationAssessment.CompletenessScore = Number(
          (mergedDetailResult.PronunciationAssessment.CompletenessScore / count).toFixed(2)
        );
        mergedDetailResult.PronunciationAssessment.FluencyScore = Number(
          (mergedDetailResult.PronunciationAssessment.FluencyScore / count).toFixed(2)
        );
        mergedDetailResult.PronunciationAssessment.ProsodyScore = hasProsody
          ? Number(
              (mergedDetailResult.PronunciationAssessment.ProsodyScore / count).toFixed(2)
            )
          : undefined;
        mergedDetailResult.PronunciationAssessment.PronScore = Number(
          (mergedDetailResult.PronunciationAssessment.PronScore / count).toFixed(2)
        );

        mergedDetailResult.Confidence =
          mergedDetailResult.Confidence / count;

        mergedDetailResult.ContentAssessmentResult.GrammarScore = Number(
          (mergedDetailResult.ContentAssessmentResult.GrammarScore / count).toFixed(2)
        );
        mergedDetailResult.ContentAssessmentResult.VocabularyScore = Number(
          (mergedDetailResult.ContentAssessmentResult.VocabularyScore / count).toFixed(2)
        );
        mergedDetailResult.ContentAssessmentResult.TopicScore = Number(
          (mergedDetailResult.ContentAssessmentResult.TopicScore / count).toFixed(2)
        );

        return mergedDetailResult;
      };

      reco.startContinuousRecognitionAsync();
    });
  };

  return {
    createAssessment,
    assess,
    continousAssess,
  };
};
