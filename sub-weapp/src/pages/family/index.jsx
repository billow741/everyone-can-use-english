import React from 'react'
import { View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import FamilyTab from '../../components/EnjoyStudyWidget/FamilyTab'
import { useAppConfig } from '../../services/configService'
import { useAudioPlayer } from '../../utils/audioPlayer'
import './index.scss'

export default function FamilyPage() {
  const appConfig = useAppConfig()
  const isAudit = !!appConfig?.auditMode

  const {
    playingAudioId,
    currentTime,
    duration,
    playAudio,
    playUserAudio,
    seekAudio,
    stopAudio
  } = useAudioPlayer(isAudit)

  Taro.useDidHide(() => {
    stopAudio()
  })

  return (
    <View className="sb-page sb-family-page">
      <FamilyTab
        isAudit={isAudit}
        playingAudioId={playingAudioId}
        currentTime={currentTime}
        duration={duration}
        playAudio={playAudio}
        playUserAudio={playUserAudio}
        seekAudio={seekAudio}
        stopAudio={stopAudio}
        onNavigateApply={() => {
          stopAudio()
          Taro.switchTab({ url: '/pages/apply/index' })
        }}
      />
    </View>
  )
}
