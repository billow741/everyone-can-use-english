import React, { useState } from 'react'
import { View, Text, Input } from '@tarojs/components'
import Taro from '@tarojs/taro'
import ContactModal from '../../components/ContactModal'
import PolicyModal from '../../components/PolicyModal'
import WebGuideModal from '../../components/WebGuideModal'
import Icon from '../../components/Icon'
import { CustomModal } from '../../components/ui'
import { API_BASE_URL, useAppConfig } from '../../services/configService'
import {
  WEB_APP_DISPLAY,
  WEB_GUIDE_STEPS,
  WEB_RESOURCE_GRID
} from '../../utils/webGuide'
import './index.scss'

const API_CRM_URL = `${API_BASE_URL}/api/v1/leads`

const GRADE_OPTIONS = ['启蒙起步', '小学低段', '小学高段', '初中']
const SLOT_OPTIONS = ['工作日晚上', '周末上午', '周末下午']
const GOAL_OPTIONS = ['开口启蒙', '发音纠音', '绘本阅读']

const PHONE_RE = /^1[3-9]\d{9}$/

function maskContact(val) {
  const s = String(val || '').trim()
  if (!s) return ''
  if (PHONE_RE.test(s)) {
    return `${s.slice(0, 3)}****${s.slice(-4)}`
  }
  if (s.length <= 4) return `${s[0]}***`
  return `${s.slice(0, 2)}***${s.slice(-2)}`
}

export default function ApplyPage() {
  const appConfig = useAppConfig()
  const applyHeroTitle = appConfig?.applyHero?.title || '预约 25 分钟英语交流体验'
  const applyHeroSubtitle =
    appConfig?.applyHero?.subtitle || '专属母语伙伴 · 牛津原版体系深度互动'

  Taro.useDidShow(() => {
    Taro.pageScrollTo({ scrollTop: 0, duration: 0 })
  })

  const [studentName, setStudentName] = useState('')
  const [selectedGrade, setSelectedGrade] = useState('')
  const [contact, setContact] = useState('')
  const [selectedSlot, setSelectedSlot] = useState('')
  const [selectedGoal, setSelectedGoal] = useState(GOAL_OPTIONS[1])
  const [focusedField, setFocusedField] = useState('')
  const [contactError, setContactError] = useState('')
  const [nameError, setNameError] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // 原地成功回执数据（提交成功后展示）
  const [submittedReceipt, setSubmittedReceipt] = useState(null)

  // 三分支结果弹窗状态: null | 'success' | 'duplicate' | 'api_error' | 'network_error' | 'agreement'
  const [resultModal, setResultModal] = useState(null)
  const [showContactModal, setShowContactModal] = useState(false)
  const [policyModal, setPolicyModal] = useState({ visible: false, type: 'privacy' })
  const [showWebGuideModal, setShowWebGuideModal] = useState(false)

  Taro.useShareAppMessage(() => {
    return {
      title: '预约 25 分钟英语交流体验 · SunnyBridge 阳光桥',
      path: '/pages/apply/index',
      imageUrl: 'https://app.sunnybridge.qzz.io/assets/qiaobao_sunny240.png'
    }
  })

  const executeSubmit = async () => {
    if (isSubmitting) return
    setIsSubmitting(true)

    const cleanName = studentName.trim()
    const cleanContact = contact.trim()

    const noteParts = [`目标倾向：${selectedGoal}`]
    if (selectedGrade) noteParts.push(`年级阶段：${selectedGrade}`)
    if (selectedSlot) noteParts.push(`期望时段：${selectedSlot}`)

    const payload = {
      name: cleanName,
      english_name: '',
      phone: cleanContact,
      wechat: '',
      course: '25分钟外教交流',
      source: '微信小程序/预约交流',
      grade_stage: selectedGrade,
      preferred_slot: selectedSlot,
      message: noteParts.join('；')
    }

    try {
      const res = await Taro.request({
        url: API_CRM_URL,
        method: 'POST',
        header: { 'Content-Type': 'application/json' },
        data: payload,
        timeout: 8000
      })

      setIsSubmitting(false)
      const isOk =
        res.statusCode >= 200 &&
        res.statusCode < 300 &&
        (res.data?.success === true || res.data?.status === 'SUCCESS')

      if (isOk) {
        const receipt = {
          name: cleanName,
          slot: selectedSlot || '顾问沟通确认',
          maskedContact: maskContact(cleanContact)
        }
        setSubmittedReceipt(receipt)
        setResultModal('success')
      } else if (
        res.statusCode === 409 ||
        res.data?.error === 'duplicate' ||
        /重复|已预约/.test(String(res.data?.message || ''))
      ) {
        setResultModal('duplicate')
      } else {
        setResultModal('api_error')
      }
    } catch (err) {
      setIsSubmitting(false)
      setResultModal('network_error')
    }
  }

  const handleSubmit = () => {
    if (isSubmitting) return

    let hasErr = false
    if (!studentName.trim()) {
      setNameError('请填写孩子昵称或英文名')
      hasErr = true
    } else {
      setNameError('')
    }

    if (!contact.trim()) {
      setContactError('请填写家长手机号')
      hasErr = true
    } else if (!PHONE_RE.test(contact.trim())) {
      setContactError('请输入正确的 11 位手机号')
      hasErr = true
    } else {
      setContactError('')
    }

    if (hasErr) return

    if (!agreed) {
      setResultModal('agreement')
      return
    }

    executeSubmit()
  }

  const handleResetAfterSuccess = () => {
    setResultModal(null)
    setStudentName('')
    setContact('')
    setSelectedGrade('')
    setSelectedSlot('')
  }

  return (
    <View className="sb-apply-page">
      {/* 模块一：预约卡（.card，首屏置顶） */}
      {submittedReceipt ? (
        <View className="card sb-receipt-card">
          <View className="sb-receipt-icon-circle">
            <Icon name="check" size="40rpx" color="#FFFFFF" strokeWidth={2.5} />
          </View>
          <Text className="sb-receipt-title">预约提交成功</Text>
          <Text className="sb-receipt-sub">提交成功，顾问会与您确认时间</Text>

          <View className="sb-receipt-summary">
            <View className="sb-receipt-row">
              <Text className="sb-receipt-label">孩子昵称</Text>
              <Text className="sb-receipt-val">{submittedReceipt.name}</Text>
            </View>
            <View className="sb-receipt-row">
              <Text className="sb-receipt-label">期望时段</Text>
              <Text className="sb-receipt-val">{submittedReceipt.slot}</Text>
            </View>
            <View className="sb-receipt-row">
              <Text className="sb-receipt-label">联系方式</Text>
              <Text className="sb-receipt-val tabular-nums">
                {submittedReceipt.maskedContact}
              </Text>
            </View>
          </View>

          <View
            className="btn-secondary"
            onClick={() => {
              setSubmittedReceipt(null)
              setStudentName('')
              setContact('')
            }}
          >
            <Text>修改或再次预约</Text>
          </View>
        </View>
      ) : (
        <View className="card sb-apply-form-card">
          <View className="sb-apply-card-head">
            <Text className="sb-apply-title">{applyHeroTitle}</Text>
            <Text className="sb-apply-subtitle">{applyHeroSubtitle}</Text>
          </View>

          {/* 1. 孩子昵称 / 英文名 * */}
          <View className="sb-form-field">
            <Text className="sb-field-label">
              孩子昵称 / 英文名 <Text className="sb-required">*</Text>
            </Text>
            <Input
              className={`sb-input ${focusedField === 'name' ? 'is-focused' : ''} ${
                nameError ? 'is-error' : ''
              }`}
              placeholder="请输入孩子的姓名或英文名"
              placeholderClass="sb-input-placeholder"
              value={studentName}
              onFocus={() => setFocusedField('name')}
              onBlur={() => setFocusedField('')}
              onInput={(e) => {
                setStudentName(e.detail.value)
                if (nameError) setNameError('')
              }}
            />
            {nameError ? <Text className="sb-field-error">{nameError}</Text> : null}
          </View>

          {/* 2. 年级 / 阶段（选填单选胶囊） */}
          <View className="sb-form-field">
            <Text className="sb-field-label">年级 / 阶段</Text>
            <View className="sb-option-pills">
              {GRADE_OPTIONS.map((g) => {
                const active = selectedGrade === g
                return (
                  <View
                    key={g}
                    className={`sb-option-pill ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedGrade(active ? '' : g)}
                  >
                    <Text className="sb-option-pill-txt">{g}</Text>
                  </View>
                )
              })}
            </View>
          </View>

          {/* 3. 家长手机号 * */}
          <View className="sb-form-field">
            <Text className="sb-field-label">
              家长手机号 <Text className="sb-required">*</Text>
            </Text>
            <Input
              className={`sb-input ${focusedField === 'contact' ? 'is-focused' : ''} ${
                contactError ? 'is-error' : ''
              }`}
              type="number"
              maxlength={11}
              placeholder="请输入 11 位手机号"
              placeholderClass="sb-input-placeholder"
              value={contact}
              onFocus={() => setFocusedField('contact')}
              onBlur={() => setFocusedField('')}
              onInput={(e) => {
                setContact(e.detail.value)
                if (contactError) setContactError('')
              }}
            />
            {contactError ? <Text className="sb-field-error">{contactError}</Text> : null}
          </View>

          {/* 4. 期望交流时段（选填单选胶囊） */}
          <View className="sb-form-field">
            <Text className="sb-field-label">期望交流时段</Text>
            <View className="sb-option-pills">
              {SLOT_OPTIONS.map((slot) => {
                const active = selectedSlot === slot
                return (
                  <View
                    key={slot}
                    className={`sb-option-pill ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedSlot(active ? '' : slot)}
                  >
                    <Text className="sb-option-pill-txt">{slot}</Text>
                  </View>
                )
              })}
            </View>
          </View>

          {/* 5. 目标倾向（3 选 1 分段选择器，保留现行） */}
          <View className="sb-form-field">
            <Text className="sb-field-label">目标倾向</Text>
            <View className="sb-segmented">
              {GOAL_OPTIONS.map((goal) => {
                const active = selectedGoal === goal
                return (
                  <View
                    key={goal}
                    className={`sb-segmented-item ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedGoal(goal)}
                  >
                    <Text className="sb-segmented-txt">{goal}</Text>
                  </View>
                )
              })}
            </View>
          </View>

          {/* 同意行（保留） */}
          <View className="sb-agreement-row" onClick={() => setAgreed(!agreed)}>
            <View className={`sb-checkbox ${agreed ? 'is-checked' : ''}`}>
              {agreed && <Icon name="check" size="22rpx" color="#FFFFFF" strokeWidth={2.5} />}
            </View>
            <View className="sb-agreement-text-wrap">
              <Text className="sb-agreement-txt">已阅读并同意 </Text>
              <Text
                className="sb-agreement-link"
                onClick={(e) => {
                  e.stopPropagation()
                  setPolicyModal({ visible: true, type: 'agreement' })
                }}
              >
                《用户服务协议》
              </Text>
              <Text className="sb-agreement-txt"> 与 </Text>
              <Text
                className="sb-agreement-link"
                onClick={(e) => {
                  e.stopPropagation()
                  setPolicyModal({ visible: true, type: 'privacy' })
                }}
              >
                《隐私政策》
              </Text>
            </View>
          </View>

          {/* 提交按钮 */}
          <View
            className={`btn-primary ${isSubmitting ? 'is-disabled' : ''}`}
            onClick={handleSubmit}
          >
            <Text>{isSubmitting ? '提交中…' : '提交预约'}</Text>
          </View>

          <Text className="sb-apply-foot-note">信息仅用于交流时间沟通，不作他用</Text>
        </View>
      )}

      {/* 分区隔断：通栏分隔 + 独立分区标题（与上方预约表单彻底区分两条路径） */}
      <View className="sb-apply-web-divider">
        <View className="sb-apply-divider-line" />
        <Text className="sb-apply-divider-tag">不用预约 · 自主体验</Text>
        <View className="sb-apply-divider-line" />
      </View>

      <View className="sb-web-section-header">
        <Text className="sb-web-section-title">网页端体验 · 不用预约</Text>
        <Text className="sb-web-section-sub">
          先去网页端体验全部内容，不用预约
        </Text>
      </View>

      {/* 模块二：网页版资源目录卡（独立样式 sb-web-catalog-card，不含 .card，审核态与正式版完全同构可见，绝不折叠隐藏） */}
      <View className="sb-web-catalog-card">
        <Text className="sb-web-catalog-title">SunnyBridge 网页端完整资源</Text>

        <View className="sb-web-resource-grid">
          {WEB_RESOURCE_GRID.map((item) => (
            <View key={item.title} className="sb-web-grid-cell">
              <Text className="sb-web-cell-title">{item.title}</Text>
              <Text className="sb-web-cell-desc">{item.desc}</Text>
            </View>
          ))}
        </View>

        <View className="sb-web-url-row">
          <View className="sb-web-url-box">
            <Text className="sb-web-url-txt" selectable>{WEB_APP_DISPLAY}</Text>
          </View>
          <View
            className="btn-primary sb-web-copy-btn"
            onClick={() => setShowWebGuideModal(true)}
          >
            <Text>打开网页版</Text>
          </View>
        </View>

        <View className="sb-web-guide-list">
          {WEB_GUIDE_STEPS.map((line, i) => (
            <Text key={i} className="sb-web-guide-line">
              {i + 1}. {line}
            </Text>
          ))}
        </View>
      </View>

      {/* 三分支结果弹窗（成功 / 去重 / 失败 / 断网 + 协议） */}
      <CustomModal
        visible={resultModal === 'success'}
        status="success"
        title="提交成功"
        message="提交成功，顾问会与您确认时间"
        primaryText="我知道了"
        onPrimary={handleResetAfterSuccess}
        onClose={handleResetAfterSuccess}
      >
        {submittedReceipt && (
          <View className="sb-modal-receipt-box">
            <Text className="sb-modal-receipt-line">
              昵称：{submittedReceipt.name}
            </Text>
            <Text className="sb-modal-receipt-line">
              时段：{submittedReceipt.slot}
            </Text>
            <Text className="sb-modal-receipt-line tabular-nums">
              联系：{submittedReceipt.maskedContact}
            </Text>
          </View>
        )}
      </CustomModal>

      <CustomModal
        visible={resultModal === 'duplicate'}
        status="info"
        title="已有预约记录"
        message="该联系方式已提交过交流申请，顾问会尽快与您联系确认时间；您也可以直接添加顾问微信沟通。"
        primaryText="我知道了"
        secondaryText="直接联系顾问"
        onPrimary={() => setResultModal(null)}
        onSecondary={() => {
          setResultModal(null)
          setShowContactModal(true)
        }}
        onClose={() => setResultModal(null)}
      />

      <CustomModal
        visible={resultModal === 'api_error'}
        status="error"
        title="提交失败，请重试"
        message="网络或服务异常，预约没有提交成功"
        primaryText="重新提交"
        secondaryText="直接联系顾问"
        onPrimary={() => {
          setResultModal(null)
          executeSubmit()
        }}
        onSecondary={() => {
          setResultModal(null)
          setShowContactModal(true)
        }}
        onClose={() => setResultModal(null)}
      />

      <CustomModal
        visible={resultModal === 'network_error'}
        status="error"
        title="网络异常，请检查后重试"
        message="网络或服务异常，预约没有提交成功"
        primaryText="重新提交"
        secondaryText="直接联系顾问"
        onPrimary={() => {
          setResultModal(null)
          executeSubmit()
        }}
        onSecondary={() => {
          setResultModal(null)
          setShowContactModal(true)
        }}
        onClose={() => setResultModal(null)}
      />

      <CustomModal
        visible={resultModal === 'agreement'}
        status="info"
        title="隐私与服务协议授权"
        message="为了向您安排 25 分钟交流体验并确认时间，请先同意《用户服务协议》与《隐私政策》。"
        primaryText="同意并提交"
        secondaryText="查看协议"
        onPrimary={() => {
          setAgreed(true)
          setResultModal(null)
          executeSubmit()
        }}
        onSecondary={() => {
          setResultModal(null)
          setPolicyModal({ visible: true, type: 'privacy' })
        }}
        onClose={() => setResultModal(null)}
      />

      <ContactModal
        visible={showContactModal}
        onClose={() => setShowContactModal(false)}
      />

      <PolicyModal
        visible={policyModal.visible}
        type={policyModal.type}
        onClose={() => setPolicyModal({ visible: false, type: 'privacy' })}
      />

      <WebGuideModal
        visible={showWebGuideModal}
        onClose={() => setShowWebGuideModal(false)}
      />
    </View>
  )
}
