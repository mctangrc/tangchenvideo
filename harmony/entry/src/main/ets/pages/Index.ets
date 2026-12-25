import { webview } from '@kit.ArkWeb';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();

  build() {
    Column() {
      Text('HAP 源码壳：核心后端待接入，当前仅加载界面与资源')
        .fontSize(12)
        .fontColor('#B45309')
        .padding({ left: 12, right: 12, top: 8, bottom: 8 })
        .width('100%')
        .backgroundColor('#FFF7E6')
      Web({ src: $rawfile('web/index.html'), controller: this.controller })
        .width('100%')
        .layoutWeight(1)
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(true)
    }
    .width('100%')
    .height('100%')
  }
}
