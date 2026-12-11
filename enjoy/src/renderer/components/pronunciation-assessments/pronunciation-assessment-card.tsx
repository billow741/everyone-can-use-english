import {
  Button,
  RadialProgress,
  Badge,
} from "@renderer/components/ui";
import { scoreColor } from "@renderer/components";
import { t } from "i18next";
import { formatDateTime } from "@renderer/lib/utils";
import { Link } from "react-router-dom";
import { getPronunciationSourceLabel } from "@renderer/lib/pronunciation-history-adapter";

export const PronunciationAssessmentCard = (props: {
  pronunciationAssessment: PronunciationAssessmentType;
  onSelect: (assessment: PronunciationAssessmentType) => void;
  onDelete?: (assessment: PronunciationAssessmentType) => void;
  onSharing: (recording: RecordingType) => void;
}) => {
  const {
    pronunciationAssessment: assessment,
    onSelect,
    onSharing,
  } = props;

  const sourceLabel = getPronunciationSourceLabel(
    (assessment as any)?.source || (assessment as any)?.target?.source
  );

  return (
    <div
      key={assessment.id}
      className="bg-background p-4 rounded-2xl border hover:shadow"
    >
      <div className="flex items-start space-x-4">
        <div className="flex-1 flex flex-col min-h-32">
          <div className="select-text line-clamp-2 text-muted-foreground font-serif pl-3 border-l-4 mb-4">
            {assessment.referenceText ||
              assessment.target?.referenceText ||
              "-"}
          </div>
          <div className="mb-3">
            <PronunciationAssessmentScoreDetail assessment={assessment} />
          </div>
          {(() => {
            const rawWords = assessment.result?.words || [];
            const issueWords = rawWords
              .filter(
                (w: any) =>
                  (w.pronunciationAssessment?.accuracyScore ?? 100) < 80 ||
                  (w.pronunciationAssessment?.errorType &&
                    w.pronunciationAssessment.errorType !== "None")
              )
              .map((w: any) => w.word);

            if (issueWords.length > 0) {
              return (
                <div className="flex items-center gap-1.5 flex-wrap text-xs text-[#123B3C] mb-3">
                  <span className="font-bold">🎯 纠偏重点:</span>
                  {issueWords.slice(0, 4).map((w: string, i: number) => (
                    <span
                      key={i}
                      className="px-1.5 py-0.5 rounded-lg bg-[#E7F2EF] border border-[#0F7B7A]/25 font-serif font-bold text-[#0A5E5D]"
                    >
                      {w}
                    </span>
                  ))}
                  {issueWords.length > 4 && (
                    <span className="text-muted-foreground">
                      等 {issueWords.length} 词
                    </span>
                  )}
                </div>
              );
            }
            if (rawWords.length > 0) {
              return (
                <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 mb-3 font-bold">
                  <span>✅ 全句发音纯正地道，无明显瑕疵</span>
                </div>
              );
            }
            return null;
          })()}
          {["Audio", "Video"].includes(assessment.target?.targetType) && (
            <div className="flex items-center gap-2 mb-4">
              <span className="text-sm">{t("source")}:</span>
              <Link
                to={`/${assessment.target.targetType.toLowerCase()}s/${
                  assessment.target.targetId
                }?segmentIndex=${assessment.target.referenceId}`}
                className="text-sm"
              >
                {t(assessment.target?.targetType?.toLowerCase())}
              </Link>
            </div>
          )}
          <div className="mt-auto flex items-center gap-2 flex-wrap">
            {sourceLabel && (
              <Badge
                variant="outline"
                className="text-xs font-semibold bg-[#E7F2EF] text-[#0A5E5D] border-[#D3E4DE]"
              >
                {sourceLabel}
              </Badge>
            )}
            {assessment.language && (
              <Badge variant="secondary">{assessment.language}</Badge>
            )}
            <div className="text-xs text-muted-foreground">
              {formatDateTime(assessment.createdAt)}
            </div>
          </div>
        </div>
        <div className="h-32">
          <RadialProgress
            className="w-20 h-20 mx-auto mb-2"
            ringClassName={`${scoreColor(assessment.pronunciationScore || 0)}`}
            progress={assessment.pronunciationScore || 0}
            fontSize={24}
          />
          <div className="flex items-center justify-center gap-2">
            <Button
              onClick={() => onSelect(assessment)}
              variant="outline"
              size="sm"
            >
              {t("detail")}
            </Button>
            <Button
              onClick={() =>
                onSharing(
                  assessment.target ||
                    ({
                      id: assessment.targetId || assessment.id,
                      referenceText:
                        assessment.referenceText ||
                        assessment.result?.display ||
                        "",
                      pronunciationAssessment: assessment,
                    } as any)
                )
              }
              variant="outline"
              size="sm"
            >
              {t("share")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PronunciationAssessmentScoreDetail = (props: {
  assessment: PronunciationAssessmentType;
  pronunciationScore?: boolean;
  accuracyScore?: boolean;
  fluencyScore?: boolean;
  completenessScore?: boolean;
  prosodyScore?: boolean;
  grammarScore?: boolean;
  vocabularyScore?: boolean;
  topicScore?: boolean;
}) => {
  const {
    assessment,
    pronunciationScore = true,
    accuracyScore = true,
    fluencyScore = true,
    completenessScore = true,
    prosodyScore = true,
    grammarScore = true,
    vocabularyScore = true,
    topicScore = true,
  } = props;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {[
        {
          label: t("models.pronunciationAssessment.pronunciationScore"),
          value: assessment.pronunciationScore,
          show: pronunciationScore,
        },
        {
          label: t("models.pronunciationAssessment.accuracyScore"),
          value: assessment.accuracyScore,
          show: accuracyScore,
        },
        {
          label: t("models.pronunciationAssessment.fluencyScore"),
          value: assessment.fluencyScore,
          show: fluencyScore,
        },
        {
          label: t("models.pronunciationAssessment.completenessScore"),
          value: assessment.completenessScore,
          show: completenessScore,
        },
        {
          label: t("models.pronunciationAssessment.prosodyScore"),
          value: assessment.prosodyScore,
          show: prosodyScore,
        },
        {
          label: t("models.pronunciationAssessment.grammarScore"),
          value: assessment.grammarScore,
          show: grammarScore,
        },
        {
          label: t("models.pronunciationAssessment.vocabularyScore"),
          value: assessment.vocabularyScore,
          show: vocabularyScore,
        },
        {
          label: t("models.pronunciationAssessment.topicScore"),
          value: assessment.topicScore,
          show: topicScore,
        },
      ].map(({ label, value, show }) => {
        if (!show) return null;
        if (value === null) {
          return (
            <div key={label} className="flex items-center gap-2">
              <span className="text-muted-foreground text-sm">{label}:</span>
              <span className="text-sm font-bold text-muted-foreground">—</span>
            </div>
          );
        }
        if (typeof value === "number") {
          return (
            <div key={label} className="flex items-center gap-2">
              <span className="text-muted-foreground text-sm">{label}:</span>
              <span className={`text-sm font-bold ${scoreColor(value || 0)}`}>
                {value}
              </span>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
};
