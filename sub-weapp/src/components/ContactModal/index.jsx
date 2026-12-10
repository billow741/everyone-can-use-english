import React from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useAppConfig } from '../../services/configService'
import { CustomModal } from '../ui'
import './index.scss'

export default function ContactModal({ visible, onClose }) {
  const appConfig = useAppConfig()
  const wechatId = appConfig?.contactConfig?.wechatId || 'SunnyBridge_Helper'
  const title = appConfig?.contactConfig?.consultantTitle || '专属少儿英语伴学顾问'

  const handleCopyWechat = () => {
    Taro.setClipboardData({
      data: wechatId,
      success: () => {
        Taro.showToast({ title: '微信号已复制', icon: 'success' })
        onClose && onClose()
      }
    })
  }

  return (
    <CustomModal
      visible={visible}
      status="success"
      title={title}
      message="添加顾问微信，协助您安排 25 分钟外教交流"
      primaryText="复制微信号"
      secondaryText="关闭"
      onPrimary={handleCopyWechat}
      onSecondary={onClose}
      onClose={onClose}
    >
      <View className="sb-contact-wechat-box">
        <Text className="sb-contact-wechat-label">顾问微信号</Text>
        <Text className="sb-contact-wechat-id">{wechatId}</Text>
      </View>
    </CustomModal>
  )
}
