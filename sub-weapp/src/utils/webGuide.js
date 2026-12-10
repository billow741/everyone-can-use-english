import Taro from '@tarojs/taro'

export const WEB_APP_URL = 'https://app.sunnybridge.qzz.io'
export const WEB_APP_DISPLAY = 'app.sunnybridge.qzz.io'

export const WEB_GUIDE_STEPS = [
  '点击下方按钮复制网页版网址',
  '打开手机或电脑浏览器，粘贴网址即可打开完整版'
]

export const WEB_RESOURCE_GRID = [
  { title: '39 个音素', desc: '3D 口型与舌位示范' },
  { title: '82 个词族', desc: '完整五步拼读练习' },
  { title: '344 册绘本', desc: '家庭版＋学校版分级库' },
  { title: '七大版块', desc: '听故事/对话/VOA/寓言等' }
]

export const WEB_RESOURCE_OVERVIEW = {
  title: 'SunnyBridge 网页端完整资源',
  summary: '网页端提供 39 个音素、82 个词族、344 册绘本与七大版块学习内容',
  detail: '包含 3D 口型与舌位示范、完整五步拼读练习、家庭版＋学校版分级绘本与多场景听力阅读。'
}

export function copyWebAppUrl({ onCopied, onFailed } = {}) {
  const handleSuccess = () => {
    Taro.showToast({
      title: '已复制网址，请粘贴至浏览器或微信文件传输助手打开',
      icon: 'none',
      duration: 2500
    })
    onCopied && onCopied()
  }

  const handleFailure = (err) => {
    onFailed && onFailed(err)
  }

  try {
    Taro.setClipboardData({
      data: WEB_APP_URL,
      success: handleSuccess,
      fail: (err) => {
        console.warn('[webGuide] setClipboardData failed (attempt 1):', {
          errMsg: err?.errMsg,
          errCode: err?.errCode ?? err?.errno,
          err
        })
        setTimeout(() => {
          try {
            Taro.setClipboardData({
              data: WEB_APP_URL,
              success: handleSuccess,
              fail: (retryErr) => {
                console.warn('[webGuide] setClipboardData failed (retry):', {
                  errMsg: retryErr?.errMsg,
                  errCode: retryErr?.errCode ?? retryErr?.errno,
                  err: retryErr
                })
                handleFailure(retryErr)
              }
            })
          } catch (retryCatchErr) {
            console.warn('[webGuide] setClipboardData retry threw:', {
              errMsg: retryCatchErr?.errMsg,
              errCode: retryCatchErr?.errCode ?? retryCatchErr?.errno,
              err: retryCatchErr
            })
            handleFailure(retryCatchErr)
          }
        }, 300)
      }
    })
  } catch (e) {
    console.warn('[webGuide] setClipboardData threw:', {
      errMsg: e?.errMsg,
      errCode: e?.errCode ?? e?.errno,
      err: e
    })
    handleFailure(e)
  }
}
