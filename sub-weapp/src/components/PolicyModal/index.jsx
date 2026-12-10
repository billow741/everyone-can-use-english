import React from 'react'
import { View, Text, ScrollView } from '@tarojs/components'
import Icon from '../Icon'
import './index.scss'

export default function PolicyModal({ visible, type, onClose }) {
  if (!visible) return null

  const isPrivacy = type === 'privacy'

  return (
    <View className="sb-policy-mask" onClick={onClose} catchMove>
      <View className="sb-policy-card" onClick={(e) => e.stopPropagation()}>
        <View className="sb-policy-header">
          <Text className="sb-policy-title">
            {isPrivacy ? '《隐私政策与个人信息保护声明》' : '《用户服务协议》'}
          </Text>
          <View className="sb-policy-close" onClick={onClose}>
            <Icon name="x" size="32rpx" color="#6B7280" />
          </View>
        </View>

        <ScrollView scrollY className="sb-policy-body">
          {isPrivacy ? (
            <View className="sb-policy-content">
              <Text className="sb-policy-time">更新及生效日期：2026年12月</Text>

              <View className="sb-policy-sec">
                <Text className="sb-policy-heading">引言与合规承诺</Text>
                <Text className="sb-policy-p">
                  SunnyBridge 阳光桥小程序（以下简称“我们”）高度重视用户的个人隐私与信息安全，严格遵守相关法律法规收集并保护您的个人信息。
                </Text>
              </View>

              <View className="sb-policy-sec">
                <Text className="sb-policy-heading">一、我们收集的信息及具体用途</Text>
                <Text className="sb-policy-p">
                  1. 家长电话：在您主动填写并同意授权后收集，仅用于向您确认 25 分钟外教交流时间与回访沟通，绝不用于未经授权的第三方推广。
                </Text>
                <Text className="sb-policy-p">
                  2. 孩子姓名/昵称：仅用于交流前沟通与顾问称呼，您可填写英文名或小名。
                </Text>
                <Text className="sb-policy-p">
                  3. 麦克风权限：仅在您主动点击「开始跟读」时申请使用，用于录制单句发音音频进行即时跟读反馈与本地回放，体验结束后不作长期留存。
                </Text>
              </View>

              <View className="sb-policy-sec">
                <Text className="sb-policy-heading">二、信息安全与权利保障</Text>
                <Text className="sb-policy-p">
                  我们采用加密传输保障信息安全，仅授权负责预约回访的顾问查阅。您可随时联系顾问撤回授权或删除相关信息。
                </Text>
              </View>
            </View>
          ) : (
            <View className="sb-policy-content">
              <Text className="sb-policy-time">更新及生效日期：2026年12月</Text>

              <View className="sb-policy-sec">
                <Text className="sb-policy-heading">一、服务内容</Text>
                <Text className="sb-policy-p">
                  本小程序提供少儿英语跟读体验、自然拼读体验、牛津精选绘本试读及 25 分钟外教交流预约登记服务。
                </Text>
              </View>

              <View className="sb-policy-sec">
                <Text className="sb-policy-heading">二、未成年人保护提示</Text>
                <Text className="sb-policy-p">
                  若您是未成年人的监护人，请在监护与指导下协助孩子使用跟读与试读功能；交流预约须由具备完全民事行为能力的监护人操作确认。
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        <View className="sb-policy-foot">
          <View className="sb-btn-primary" onClick={onClose}>
            <Text>我已阅读并知悉</Text>
          </View>
        </View>
      </View>
    </View>
  )
}
