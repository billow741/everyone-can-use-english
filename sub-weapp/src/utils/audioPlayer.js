import { useState, useRef, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { API_BASE_URL } from '../services/configService'

const AUDIO_LOAD_TIMEOUT_MS = 5000

/**
 * 统一单实例音频播放 Hook（支持 progress 追踪、seek 寻址、auditMode 禁用 /api/ai/tts、失败诊断与会话级缓存）
 */
export function useAudioPlayer(isAudit = false) {
  const [playingAudioId, setPlayingAudioId] = useState(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const playingAudioIdRef = useRef(null)
  const audioCtxRef = useRef(null)
  const pollTimerRef = useRef(null)
  const playTimeoutRef = useRef(null)
  const downloadTimerRef = useRef(null)
  const downloadTaskRef = useRef(null)
  const downloadingAudioIdRef = useRef(null)
  const requestSeqRef = useRef(0)
  const unmountedRef = useRef(false)
  const ttsCacheRef = useRef(new Map())
  const lastErrorRef = useRef(null)

  const updatePlayingAudioId = (id) => {
    playingAudioIdRef.current = id
    setPlayingAudioId(id)
  }

  const clearPoll = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  const clearPlayTimeout = () => {
    if (playTimeoutRef.current) {
      clearTimeout(playTimeoutRef.current)
      playTimeoutRef.current = null
    }
  }

  const clearDownloadPending = () => {
    if (downloadTimerRef.current) {
      clearTimeout(downloadTimerRef.current)
      downloadTimerRef.current = null
    }
    const task = downloadTaskRef.current
    downloadTaskRef.current = null
    if (task && typeof task.abort === 'function') {
      try {
        task.abort()
      } catch (e) {}
    }
    downloadingAudioIdRef.current = null
  }

  const recordAudioError = (detail) => {
    const entry = { ts: Date.now(), ...detail }
    lastErrorRef.current = entry
    console.warn('[audioPlayer]', entry)
    return entry
  }

  const stopAudio = () => {
    requestSeqRef.current += 1
    clearDownloadPending()
    clearPlayTimeout()
    clearPoll()
    const prevCtx = audioCtxRef.current
    audioCtxRef.current = null
    if (prevCtx) {
      try {
        prevCtx.stop()
        prevCtx.destroy()
      } catch (e) {}
    }
    updatePlayingAudioId(null)
    setCurrentTime(0)
  }

  const playUrl = (src, audioId, cacheKey = '') => {
    if (!src) return
    try {
      if (playingAudioIdRef.current === audioId && audioCtxRef.current) {
        stopAudio()
        return
      }
      clearPlayTimeout()
      clearPoll()
      const prevCtx = audioCtxRef.current
      audioCtxRef.current = null
      if (prevCtx) {
        try {
          prevCtx.stop()
          prevCtx.destroy()
        } catch (e) {}
      }
      if (Taro.setInnerAudioOption) {
        try {
          Taro.setInnerAudioOption({
            obeyMuteSwitch: false,
            mixWithOtherAudio: false
          })
        } catch (e) {}
      }
      const ctx = Taro.createInnerAudioContext()
      audioCtxRef.current = ctx
      ctx.src = src
      setCurrentTime(0)
      setDuration(0)

      let hasStartedPlaying = false
      const markPlaybackReady = () => {
        if (!hasStartedPlaying) {
          hasStartedPlaying = true
          clearPlayTimeout()
        }
      }

      const syncProgress = () => {
        if (unmountedRef.current || audioCtxRef.current !== ctx) return
        const d = Number(ctx.duration) || 0
        const t = Number(ctx.currentTime) || 0
        if (d > 0) setDuration(d)
        if (t >= 0) {
          setCurrentTime(t)
          if (t > 0) markPlaybackReady()
        }
      }

      ctx.onPlay(() => {
        if (unmountedRef.current || audioCtxRef.current !== ctx) return
        markPlaybackReady()
        updatePlayingAudioId(audioId)
        syncProgress()
      })
      if (ctx.onCanplay) {
        ctx.onCanplay(() => {
          if (unmountedRef.current || audioCtxRef.current !== ctx) return
          markPlaybackReady()
          syncProgress()
        })
      }
      if (ctx.onTimeUpdate) {
        ctx.onTimeUpdate(syncProgress)
      }
      ctx.onEnded(() => {
        if (unmountedRef.current || audioCtxRef.current !== ctx) return
        clearPlayTimeout()
        clearPoll()
        updatePlayingAudioId(null)
        setCurrentTime(0)
      })
      ctx.onStop(() => {
        if (unmountedRef.current || audioCtxRef.current !== ctx) return
        clearPlayTimeout()
        clearPoll()
        updatePlayingAudioId(null)
        setCurrentTime(0)
      })
      ctx.onError((res) => {
        if (unmountedRef.current || audioCtxRef.current !== ctx) return
        clearPlayTimeout()
        clearPoll()
        audioCtxRef.current = null
        try {
          ctx.destroy()
        } catch (e) {}
        if (cacheKey && ttsCacheRef.current.get(cacheKey) === src) {
          ttsCacheRef.current.delete(cacheKey)
        }
        updatePlayingAudioId(null)
        setCurrentTime(0)
        const errCode = res?.errCode ?? res?.code ?? 'unknown'
        const errMsg = res?.errMsg || res?.message || ''
        recordAudioError({
          source: 'innerAudioOnError',
          audioId,
          errCode,
          errMsg,
          src
        })
        Taro.showToast({
          title: `音频加载失败(${errCode})，请稍后重试`,
          icon: 'none',
          duration: 2500
        })
      })

      playTimeoutRef.current = setTimeout(() => {
        playTimeoutRef.current = null
        if (unmountedRef.current || audioCtxRef.current !== ctx || hasStartedPlaying) {
          return
        }
        clearPoll()
        audioCtxRef.current = null
        try {
          ctx.stop()
          ctx.destroy()
        } catch (e) {}
        if (cacheKey && ttsCacheRef.current.get(cacheKey) === src) {
          ttsCacheRef.current.delete(cacheKey)
        }
        updatePlayingAudioId(null)
        setCurrentTime(0)
        recordAudioError({
          source: 'playTimeout',
          audioId,
          errMsg: `audio play timeout after ${AUDIO_LOAD_TIMEOUT_MS}ms`,
          src
        })
        Taro.showToast({
          title: '原声加载失败，请检查网络或稍后重试',
          icon: 'none',
          duration: 2500
        })
      }, AUDIO_LOAD_TIMEOUT_MS)

      // 250ms 轮询兜底（spec §11.3：保证真机/模拟器 onTimeUpdate 回调不足时仍可驱动进度条）
      pollTimerRef.current = setInterval(syncProgress, 250)
      updatePlayingAudioId(audioId)
      ctx.play()
    } catch (e) {
      clearPlayTimeout()
      clearPoll()
      updatePlayingAudioId(null)
      recordAudioError({
        source: 'playUrlException',
        audioId,
        errMsg: e?.message || String(e),
        src
      })
      Taro.showToast({
        title: '原声加载失败，请检查网络或稍后重试',
        icon: 'none',
        duration: 2500
      })
    }
  }

  const seekAudio = (ratio) => {
    const ctx = audioCtxRef.current
    if (!ctx) return
    const dur = Number(ctx.duration) || duration || 0
    if (dur <= 0) return
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0))
    const targetSec = clamped * dur
    try {
      ctx.seek(targetSec)
      setCurrentTime(targetSec)
    } catch (e) {}
  }

  const playAudio = (rawText, audioId, staticUrl = '') => {
    const trimmedStaticUrl = typeof staticUrl === 'string' ? staticUrl.trim() : ''
    const resolvedStaticUrl = trimmedStaticUrl.startsWith('/')
      ? `${API_BASE_URL}${trimmedStaticUrl}`
      : trimmedStaticUrl

    if (isAudit) {
      if (resolvedStaticUrl && !resolvedStaticUrl.includes('/api/ai/')) {
        if (playingAudioIdRef.current === audioId && audioCtxRef.current) {
          stopAudio()
          return
        }
        requestSeqRef.current += 1
        clearDownloadPending()
        playUrl(resolvedStaticUrl, audioId)
      } else {
        Taro.showToast({ title: '音频暂不可用，请稍后再试', icon: 'none' })
      }
      return
    }

    if (resolvedStaticUrl) {
      if (playingAudioIdRef.current === audioId && audioCtxRef.current) {
        stopAudio()
        return
      }
      requestSeqRef.current += 1
      clearDownloadPending()
      playUrl(resolvedStaticUrl, audioId)
      return
    }

    const clean = String(rawText || '')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/[*_#`~]/g, '')
      .trim()
    if (!clean) return

    if (playingAudioIdRef.current === audioId && audioCtxRef.current) {
      stopAudio()
      return
    }

    if (downloadingAudioIdRef.current === audioId) {
      return
    }

    const ttsUrl = `${API_BASE_URL}/api/ai/tts?text=${encodeURIComponent(
      clean
    )}&voice=en-US-AnaNeural&rate=-5%25`

    const cachedPath = ttsCacheRef.current.get(ttsUrl)
    if (cachedPath) {
      requestSeqRef.current += 1
      clearDownloadPending()
      playUrl(cachedPath, audioId, ttsUrl)
      return
    }

    clearDownloadPending()
    const mySeq = ++requestSeqRef.current
    downloadingAudioIdRef.current = audioId
    let settled = false

    const isStale = () => unmountedRef.current || requestSeqRef.current !== mySeq

    const clearAttempt = () => {
      if (downloadTimerRef.current) {
        clearTimeout(downloadTimerRef.current)
        downloadTimerRef.current = null
      }
      if (downloadingAudioIdRef.current === audioId) {
        downloadingAudioIdRef.current = null
      }
      downloadTaskRef.current = null
    }

    downloadTimerRef.current = setTimeout(() => {
      if (settled) return
      settled = true
      const task = downloadTaskRef.current
      clearAttempt()
      if (task && typeof task.abort === 'function') {
        try {
          task.abort()
        } catch (e) {}
      }
      if (isStale()) return
      recordAudioError({
        source: 'downloadTimeout',
        audioId,
        errMsg: `downloadFile timeout after ${AUDIO_LOAD_TIMEOUT_MS}ms`,
        url: ttsUrl
      })
      Taro.showToast({
        title: '原声加载失败，请检查网络或稍后重试',
        icon: 'none',
        duration: 2500
      })
    }, AUDIO_LOAD_TIMEOUT_MS)

    try {
      downloadTaskRef.current = Taro.downloadFile({
        url: ttsUrl,
        success: (res) => {
          if (settled) return
          settled = true
          clearAttempt()
          if (isStale()) return
          if (res && res.statusCode === 200 && res.tempFilePath) {
            ttsCacheRef.current.set(ttsUrl, res.tempFilePath)
            playUrl(res.tempFilePath, audioId, ttsUrl)
          } else {
            recordAudioError({
              source: 'downloadFileStatus',
              audioId,
              statusCode: res?.statusCode ?? 'unknown',
              url: ttsUrl
            })
            playUrl(ttsUrl, audioId)
          }
        },
        fail: (err) => {
          if (settled) return
          settled = true
          clearAttempt()
          if (isStale()) return
          const errMsg = String(err?.errMsg || err?.message || 'unknown')
          const isDomainError = /not in domain list/i.test(errMsg)
          const isTimeoutError = /timeout|time out/i.test(errMsg)
          recordAudioError({
            source: 'downloadFileFail',
            audioId,
            errMsg,
            isDomainError,
            isTimeoutError,
            url: ttsUrl
          })
          if (isDomainError) {
            Taro.showToast({
              title: '原声域名未配置(not in domain list)',
              icon: 'none',
              duration: 2800
            })
            return
          }
          playUrl(ttsUrl, audioId)
        }
      })
    } catch (e) {
      if (!settled) {
        settled = true
        clearAttempt()
        if (!isStale()) {
          recordAudioError({
            source: 'downloadFileException',
            audioId,
            errMsg: e?.message || String(e),
            url: ttsUrl
          })
          playUrl(ttsUrl, audioId)
        }
      }
    }
  }

  const playUserAudio = (filePath, audioId = 'user_record') => {
    if (!filePath) {
      Taro.showToast({ title: '暂未获取到录音文件', icon: 'none' })
      return
    }
    if (playingAudioIdRef.current === audioId && audioCtxRef.current) {
      stopAudio()
      return
    }
    requestSeqRef.current += 1
    clearDownloadPending()
    playUrl(filePath, audioId)
  }

  useEffect(() => {
    unmountedRef.current = false
    return () => {
      unmountedRef.current = true
      clearDownloadPending()
      clearPlayTimeout()
      clearPoll()
      const ctx = audioCtxRef.current
      audioCtxRef.current = null
      if (ctx) {
        try {
          ctx.stop()
          ctx.destroy()
        } catch (e) {}
      }
    }
  }, [])

  return {
    playingAudioId,
    currentTime,
    duration,
    playAudio,
    playUserAudio,
    seekAudio,
    stopAudio,
    getLastError: () => lastErrorRef.current
  }
}
