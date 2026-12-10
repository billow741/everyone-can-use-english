import React, { useState, useEffect } from 'react'
import { View, Text } from '@tarojs/components'
import Icon from '../Icon'
import {
  WEB_APP_DISPLAY,
  WEB_GUIDE_STEPS,
  WEB_RESOURCE_GRID,
  copyWebAppUrl
} from '../../utils/webGuide'
import './index.scss'

/**
 * 网页版进入方式半屏抽屉弹窗（复制网址主入口）
 */
export default function WebGuideModal({ visible, onClose }) {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  useEffect(() => {
    if (!visible) {
      setCopied(false)
      setCopyFailed(false)
    }
  }, [visible])

  if (!visible) return null

  return (
    <View className="sb-webguide-mask" onClick={onClose} catchMove>
      <View className="sb-webguide-sheet" onClick={(e) => e.stopPropagation()}>
        <View className="sb-webguide-head">
          <Text className="sb-webguide-title">在手机或电脑打开 SunnyBridge 网页版</Text>
          <View className="sb-webguide-close" onClick={onClose}>
            <Icon name="x" size="32rpx" color="#6B7280" />
          </View>
        </View>

        <View className="sb-webguide-steps">
          {WEB_GUIDE_STEPS.map((stepText, idx) => (
            <View key={idx} className="sb-webguide-step-row">
              <View className="sb-webguide-step-num">
                <Text className="sb-webguide-step-num-txt">{idx + 1}</Text>
              </View>
              <Text className="sb-webguide-step-txt">{stepText}</Text>
            </View>
          ))}
        </View>

        <View className="sb-webguide-highlights">
          {WEB_RESOURCE_GRID.map((item) => (
            <View key={item.title} className="sb-webguide-highlight-cell">
              <Text className="sb-webguide-cell-title">{item.title}</Text>
              <Text className="sb-webguide-cell-desc">{item.desc}</Text>
            </View>
          ))}
        </View>

        <View className="sb-webguide-copy-section">
          <View className="sb-webguide-url-box">
            <Text className="sb-webguide-url-txt" selectable>{WEB_APP_DISPLAY}</Text>
          </View>
          <View
            className="btn-primary sb-webguide-copy-btn"
            onClick={() =>
              copyWebAppUrl({
                onCopied: () => {
                  setCopied(true)
                  setCopyFailed(false)
                },
                onFailed: () => {
                  setCopyFailed(true)
                }
              })
            }
          >
            <Icon name={copied ? 'check' : 'copy'} size="28rpx" color="#FFFFFF" />
            <Text>{copied ? '已复制网页版网址' : '复制网页版网址'}</Text>
          </View>
          {copyFailed && (
            <Text className="sb-webguide-copy-failed-tip">
              当前环境限制自动复制，请长按上方网址手动拷贝
            </Text>
          )}
        </View>
      </View>
    </View>
  )
}
