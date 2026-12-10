export default {
  pages: [
    'pages/index/index',
    'pages/family/index',
    'pages/stories/index',
    'pages/apply/index'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#F7F8FA',
    navigationBarTitleText: 'SunnyBridge 阳光桥',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F7F8FA'
  },
  permission: {
    'scope.record': {
      desc: '用于少儿英语发音跟读录音与跟读体验'
    }
  },
  __usePrivacyCheck__: true,
  tabBar: {
    color: '#9CA3AF',
    selectedColor: '#D97706',
    backgroundColor: '#FFFFFF',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '发音跟读',
        iconPath: 'assets/tabbar/eval.png',
        selectedIconPath: 'assets/tabbar/eval-active.png'
      },
      {
        pagePath: 'pages/family/index',
        text: '自然拼读',
        iconPath: 'assets/tabbar/family.png',
        selectedIconPath: 'assets/tabbar/family-active.png'
      },
      {
        pagePath: 'pages/stories/index',
        text: '绘本试读',
        iconPath: 'assets/tabbar/stories.png',
        selectedIconPath: 'assets/tabbar/stories-active.png'
      },
      {
        pagePath: 'pages/apply/index',
        text: '预约交流',
        iconPath: 'assets/tabbar/apply.png',
        selectedIconPath: 'assets/tabbar/apply-active.png'
      }
    ]
  }
}
