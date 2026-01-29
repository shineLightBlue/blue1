# BLEManager SDK 开发文档

## 概述

`bleManager.min.js` 是 UniApp BLE 蓝牙管理器，封装了 UniApp 蓝牙 API，并与 CFDLink 协议深度集成。提供设备扫描、连接、数据收发、录音文件传输、实时音频流等功能。

## 安装与引入

```javascript
// 引入默认单例实例 (推荐)
import bleManager from './utils/bleManager.min.js';

// 或引入类和单例
import { BLEManager, bleManager } from './utils/bleManager.min.js';
```

## 依赖模块

- `cfdlink.min.js` - CFDLink 协议模块
- `bleFileTransfer.min.js` - 文件传输模块

---

## 快速开始

```javascript
import bleManager from './utils/bleManager.min.js';

// 1. 初始化蓝牙适配器
await bleManager.initBluetoothAdapter();

// 2. 设置回调
bleManager.onDeviceFound((device) => {
  console.log('发现设备:', device.name);
});

bleManager.onConnectionStateChange((state) => {
  console.log('连接状态:', state.connected);
});

bleManager.onCFDLinkMessage((msg) => {
  console.log('收到消息:', msg);
});

// 3. 开始扫描
await bleManager.startDeviceDiscovery({
  filterNoName: true  // 过滤无名设备
});

// 4. 连接设备
await bleManager.connect(deviceId);

// 5. 发送命令
await bleManager.getDeviceName();
```

---

## API 参考

### 蓝牙适配器

#### `initBluetoothAdapter()`

初始化蓝牙适配器。**使用蓝牙功能前必须调用。**

**返回值:** `Promise<Object>`

```javascript
try {
  await bleManager.initBluetoothAdapter();
  console.log('蓝牙初始化成功');
} catch (err) {
  console.error('蓝牙初始化失败:', err);
}
```

---

#### `closeBluetoothAdapter()`

关闭蓝牙适配器。

**返回值:** `Promise<Object>`

```javascript
await bleManager.closeBluetoothAdapter();
```

---

#### `getBluetoothAdapterState()`

获取蓝牙适配器状态。

**返回值:** `Promise<Object>`

```javascript
const state = await bleManager.getBluetoothAdapterState();
console.log('蓝牙可用:', state.available);
console.log('是否扫描中:', state.discovering);
```

---

### 设备扫描

#### `startDeviceDiscovery(options)`

开始搜索蓝牙设备。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `options.allowDuplicates` | `boolean` | `false` | 是否允许重复上报 |
| `options.interval` | `number` | `0` | 上报间隔 |
| `options.filterNoName` | `boolean` | `false` | 过滤无名设备 |
| `options.services` | `Array` | - | 指定服务 UUID |

**返回值:** `Promise<Object>`

```javascript
await bleManager.startDeviceDiscovery({
  filterNoName: true,
  allowDuplicates: false
});
```

---

#### `stopDeviceDiscovery()`

停止搜索蓝牙设备。

**返回值:** `Promise<Object>`

```javascript
await bleManager.stopDeviceDiscovery();
```

---

#### `getDiscoveredDevices()`

获取已发现的设备列表。

**返回值:** `Promise<Array>` - 设备列表

```javascript
const devices = await bleManager.getDiscoveredDevices();
devices.forEach(device => {
  console.log(device.name, device.deviceId, device.RSSI);
});
```

---

### 设备连接

#### `connect(deviceId, options)`

连接蓝牙设备。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `deviceId` | `string` | - | 设备 ID |
| `options.timeout` | `number` | `10000` | 连接超时 (ms) |
| `options.enableHeartbeat` | `boolean` | `true` | 是否启用心跳 |
| `options.cfdlinkOptions` | `Object` | - | CFDLink 配置 |

**返回值:** `Promise<Object>`

```javascript
await bleManager.connect(deviceId, {
  timeout: 15000,
  enableHeartbeat: true,
  cfdlinkOptions: {
    chid: 1,
    vid: 0x0001,
    pid: 0x001C
  }
});
```

---

#### `disconnect()`

断开蓝牙连接。

**返回值:** `Promise<Object>`

```javascript
await bleManager.disconnect();
```

---

#### `isConnected()`

检查是否已连接。

**返回值:** `boolean`

```javascript
if (bleManager.isConnected()) {
  console.log('已连接');
}
```

---

### CFDLink 协议

#### `initCFDLink(options)`

初始化 CFDLink 协议。连接成功后会自动调用。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `options.chid` | `number` | `1` | 通道 ID |
| `options.vid` | `number` | `0x0001` | 厂商 ID |
| `options.pid` | `number` | `0x001C` | 产品 ID |

**返回值:** `CFDLink` - CFDLink 实例

```javascript
const cfdlink = bleManager.initCFDLink({
  chid: 1,
  vid: 0x0001,
  pid: 0x001C
});
```

---

#### `getCFDLink()`

获取 CFDLink 实例。

**返回值:** `CFDLink | null`

```javascript
const cfdlink = bleManager.getCFDLink();
```

---

#### `getCFDLinkDevices()`

获取 CFDLink 设备列表。

**返回值:** `Array` - 设备列表

```javascript
const devices = bleManager.getCFDLinkDevices();
devices.forEach(device => {
  console.log('设备ID:', device.id);
});
```

---

#### `sendCFDLinkMessage(messageBuffer, silent)`

发送 CFDLink 消息。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `messageBuffer` | `ArrayBuffer/Uint8Array` | - | 消息数据 |
| `silent` | `boolean` | `false` | 是否静默 (不打印日志) |

**返回值:** `Promise<void>`

```javascript
const msg = cfdlink.getDeviceName(targetId);
await bleManager.sendCFDLinkMessage(msg);
```

---

### 设备信息命令

#### `getDeviceName(targetId)`

获取设备名称。

```javascript
await bleManager.getDeviceName(targetId);
```

---

#### `getDeviceVersion(targetId)`

获取设备版本。

```javascript
await bleManager.getDeviceVersion(targetId);
```

---

#### `getDeviceSN(targetId)`

获取设备序列号。

```javascript
await bleManager.getDeviceSN(targetId);
```

---

#### `getDeviceInfo(targetId)`

获取设备信息。

```javascript
await bleManager.getDeviceInfo(targetId);
```

---

#### `getDeviceAlias(targetId)`

获取设备别名。

```javascript
await bleManager.getDeviceAlias(targetId);
```

---

#### `setDeviceAlias(targetId, alias)`

设置设备别名。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `alias` | `string` | 别名 |

```javascript
await bleManager.setDeviceAlias(targetId, 'MyDevice');
```

---

#### `syncTime(targetId)`

同步时间到设备。

```javascript
await bleManager.syncTime(targetId);
```

---

### 属性操作

#### `getSAttribute(targetId, attId)`

获取简洁属性。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `attId` | `number` | 属性 ID |

```javascript
await bleManager.getSAttribute(targetId, 0x01);
```

---

#### `setSAttribute(targetId, attId, data)`

设置简洁属性。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `attId` | `number` | 属性 ID |
| `data` | `Uint8Array` | 属性数据 |

```javascript
await bleManager.setSAttribute(targetId, 0x01, new Uint8Array([0x01]));
```

---

#### `getSAttributeAll(targetId, ids)`

批量获取简洁属性。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `ids` | `Array<number>` | 属性 ID 数组 |

```javascript
await bleManager.getSAttributeAll(targetId, [0x01, 0x02, 0x03]);
```

---

#### `subscribeSAttribute(targetId)`

订阅简洁属性变化。

```javascript
await bleManager.subscribeSAttribute(targetId);
```

---

#### `unsubscribeSAttribute(targetId)`

取消订阅简洁属性。

```javascript
await bleManager.unsubscribeSAttribute(targetId);
```

---

#### `getAttributeItem(targetId, path)`

获取属性项。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `path` | `string` | 属性路径 |

```javascript
await bleManager.getAttributeItem(targetId, '/device/name');
```

---

#### `getAttributeValue(targetId, path)`

获取属性值。

```javascript
await bleManager.getAttributeValue(targetId, '/device/name');
```

---

#### `setAttributeValue(targetId, path, value)`

设置属性值。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `path` | `string` | 属性路径 |
| `value` | `any` | 属性值 |

```javascript
await bleManager.setAttributeValue(targetId, '/device/alias', 'NewName');
```

---

### 透传与文件

#### `sendAnything(targetId, data)`

发送透传数据。

| 参数 | 类型 | 说明 |
|------|------|------|
| `targetId` | `Object` | 目标设备 ID |
| `data` | `Uint8Array` | 数据 |

```javascript
await bleManager.sendAnything(targetId, new Uint8Array([0x01, 0x02, 0x03]));
```

---

#### `getFileList(targetId, dir, type)`

获取文件列表 (CFDLink 协议)。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `targetId` | `Object` | - | 目标设备 ID |
| `dir` | `string` | `'/'` | 目录路径 |
| `type` | `number` | `0` | 类型 |

```javascript
await bleManager.getFileList(targetId, '/', 0);
```

---

#### `enterBootloader(targetId)`

进入 Bootloader 模式。

```javascript
await bleManager.enterBootloader(targetId);
```

---

### 录音文件传输 (私有协议 0x8007)

#### `initFileTransfer()`

初始化文件传输模块。通常会自动调用。

**返回值:** `BLEFileTransfer` - 文件传输实例

```javascript
const fileTransfer = bleManager.initFileTransfer();
```

---

#### `getRecordingFileList(maxCount, directSend)`

获取录音文件列表。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `maxCount` | `number` | `20` | 最大文件数量 |
| `directSend` | `boolean` | `false` | 是否直接发送 |

**返回值:** `Promise<void>`

```javascript
// 设置文件列表回调
bleManager.onFileListReceived((fileList) => {
  console.log('文件列表:', fileList);
  fileList.forEach(file => {
    console.log(`  ${file.fileName} (${file.timestamp})`);
  });
});

// 获取文件列表
await bleManager.getRecordingFileList(20);
```

---

#### `requestRecordingFileInfo(fileTimestamp)`

请求录音文件信息。

| 参数 | 类型 | 说明 |
|------|------|------|
| `fileTimestamp` | `number` | 文件时间戳 |

**返回值:** `Promise<void>`

```javascript
// 设置文件信息回调
bleManager.onFileInfoReceived((info) => {
  console.log('文件大小:', info.fileSize);
  console.log('总包数:', info.totalPackets);
  console.log('MD5:', info.md5);
});

// 请求文件信息
await bleManager.requestRecordingFileInfo(1703145600);
```

---

#### `startRecordingFileDownload(fileTimestamp, startSeq)`

开始下载录音文件。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `fileTimestamp` | `number` | - | 文件时间戳 |
| `startSeq` | `number` | `0` | 起始包序号 |

**返回值:** `Promise<void>`

```javascript
// 设置进度和完成回调
bleManager.onFileTransferProgress((progress) => {
  console.log(`进度: ${progress.progress}%`);
});

bleManager.onFileTransferComplete((result) => {
  console.log('下载完成:', result.fileName);
  console.log('文件大小:', result.fileSize);
  console.log('MD5 校验:', result.md5Verified ? '通过' : '失败');
  
  // 保存文件数据
  saveFile(result.data, result.fileName);
});

// 开始下载
await bleManager.startRecordingFileDownload(1703145600, 0);
```

---

#### `requestResendPacket(packetSeq)`

请求补发数据包。

| 参数 | 类型 | 说明 |
|------|------|------|
| `packetSeq` | `number` | 包序号 |

```javascript
await bleManager.requestResendPacket(15);
```

---

#### `confirmRecordingFileReceived(fileTimestamp)`

确认文件接收完成（设备会删除该文件）。

| 参数 | 类型 | 说明 |
|------|------|------|
| `fileTimestamp` | `number` | 文件时间戳 |

```javascript
await bleManager.confirmRecordingFileReceived(1703145600);
```

---

#### `getFileTransferProgress()`

获取文件传输进度。

**返回值:** `Object | null`

```javascript
const progress = bleManager.getFileTransferProgress();
if (progress) {
  console.log(`${progress.received}/${progress.total} (${progress.progress}%)`);
}
```

---

#### `resetFileTransfer()`

重置文件传输状态。

```javascript
bleManager.resetFileTransfer();
```

---

#### `manualCompleteFileTransfer()`

手动完成文件传输。

```javascript
bleManager.manualCompleteFileTransfer();
```

---

### 实时音频流 (私有协议 0x8008)

#### `startAudioStream()`

开始实时音频流。

**返回值:** `Promise<void>`

```javascript
// 设置音频流回调
bleManager.onAudioStreamStartCallback = () => {
  console.log('音频流已开启');
};

bleManager.onAudioStreamDataCallback = (data) => {
  console.log('收到音频数据:', data.data.length, 'bytes');
};

bleManager.onAudioStreamStopCallback = (info) => {
  console.log('音频流已停止, 总字节:', info.totalBytes);
};

// 开始音频流
await bleManager.startAudioStream();
```

---

#### `stopAudioStream()`

停止实时音频流。

**返回值:** `Promise<void>`

```javascript
await bleManager.stopAudioStream();
```

---

#### `getAudioStreamData()`

获取音频流缓冲区数据。

**返回值:** `Uint8Array`

```javascript
const audioData = bleManager.getAudioStreamData();
console.log('音频数据长度:', audioData.length);
```

---

#### `clearAudioStreamBuffer()`

清空音频流缓冲区。

```javascript
bleManager.clearAudioStreamBuffer();
```

---

#### `isAudioStreamActive()`

检查音频流是否活跃。

**返回值:** `boolean`

```javascript
if (bleManager.isAudioStreamActive()) {
  console.log('音频流正在传输');
}
```

---

### 回调设置

#### `onDataReceived(callback)`

设置原始数据接收回调。

```javascript
bleManager.onDataReceived((value) => {
  const data = new Uint8Array(value);
  console.log('收到原始数据:', data);
});
```

---

#### `onDeviceFound(callback)`

设置设备发现回调。

```javascript
bleManager.onDeviceFound((device) => {
  console.log('发现设备:', device.name, device.deviceId);
});
```

---

#### `onConnectionStateChange(callback)`

设置连接状态变化回调。

```javascript
bleManager.onConnectionStateChange((state) => {
  console.log('设备:', state.deviceId, '连接状态:', state.connected);
});
```

---

#### `onCFDLinkMessage(callback)`

设置 CFDLink 消息回调。

```javascript
bleManager.onCFDLinkMessage((msg) => {
  console.log('消息类型:', msg.type);
  console.log('消息ID:', msg.msid);
  console.log('数据:', msg.payload);
});
```

---

#### `onDeviceLogin(callback)`

设置设备上线回调。

```javascript
bleManager.onDeviceLogin((deviceId, info) => {
  console.log('设备上线:', deviceId, info);
});
```

---

#### `onDeviceLogout(callback)`

设置设备离线回调。

```javascript
bleManager.onDeviceLogout((deviceId) => {
  console.log('设备离线:', deviceId);
});
```

---

#### `onFileListReceived(callback)`

设置文件列表接收回调。

```javascript
bleManager.onFileListReceived((fileList) => {
  // fileList: [{timestamp, fileName, displayName}, ...]
  console.log('文件数量:', fileList.length);
});
```

---

#### `onFileInfoReceived(callback)`

设置文件信息接收回调。

```javascript
bleManager.onFileInfoReceived((info) => {
  // info: {md5, fileSize, totalPackets, packetSize}
  console.log('文件信息:', info);
});
```

---

#### `onFileTransferProgress(callback)`

设置文件传输进度回调。

```javascript
bleManager.onFileTransferProgress((progress) => {
  // progress: {received, total, progress, currentSeq, bytesReceived}
  console.log(`进度: ${progress.progress}%`);
});
```

---

#### `onFileTransferComplete(callback)`

设置文件传输完成回调。

```javascript
bleManager.onFileTransferComplete((result) => {
  // result: {timestamp, fileName, fileSize, md5, expectedMd5, md5Verified, data, duration, speed}
  console.log('传输完成:', result.fileName);
});
```

---

#### `onFileTransferError(callback)`

设置文件传输错误回调。

```javascript
bleManager.onFileTransferError((error) => {
  // error: {code, message}
  console.error('传输错误:', error.message);
});
```

---

### 工具方法

#### `bufferToHex(buffer)`

Buffer 转 Hex 字符串。

```javascript
const hex = bleManager.bufferToHex(new Uint8Array([0x01, 0x02]));
// 返回: "01 02"
```

---

#### `hexToBuffer(hex)`

Hex 字符串转 Buffer。

```javascript
const buffer = bleManager.hexToBuffer('01 02 03');
// 返回: ArrayBuffer
```

---

#### `delay(ms)`

延迟函数。

```javascript
await bleManager.delay(1000);  // 延迟 1 秒
```

---

### 属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `isBluetoothAdapterReady` | `boolean` | 蓝牙适配器是否就绪 |
| `isScanning` | `boolean` | 是否正在扫描 |
| `devices` | `Array` | 已发现的设备列表 |
| `connectedDeviceId` | `string` | 已连接的设备 ID |
| `mtu` | `number` | 当前 MTU 值 |

---

## 完整使用示例

### 扫描并连接设备

```javascript
import bleManager from './utils/bleManager.min.js';

export default {
  data() {
    return {
      devices: [],
      connected: false
    };
  },
  
  async onLoad() {
    // 初始化蓝牙
    await bleManager.initBluetoothAdapter();
    
    // 设置回调
    bleManager.onDeviceFound((device) => {
      this.devices.push(device);
    });
    
    bleManager.onConnectionStateChange((state) => {
      this.connected = state.connected;
    });
    
    bleManager.onCFDLinkMessage((msg) => {
      this.handleMessage(msg);
    });
  },
  
  methods: {
    async startScan() {
      this.devices = [];
      await bleManager.startDeviceDiscovery({ filterNoName: true });
    },
    
    async stopScan() {
      await bleManager.stopDeviceDiscovery();
    },
    
    async connectDevice(deviceId) {
      await bleManager.connect(deviceId);
      
      // 连接成功后同步时间
      const devices = bleManager.getCFDLinkDevices();
      if (devices.length > 0) {
        await bleManager.syncTime(devices[0].id);
      }
    },
    
    handleMessage(msg) {
      console.log('收到消息:', msg);
    }
  },
  
  onUnload() {
    bleManager.disconnect();
    bleManager.closeBluetoothAdapter();
  }
};
```

### 下载录音文件

```javascript
import bleManager from './utils/bleManager.min.js';

export default {
  data() {
    return {
      fileList: [],
      downloadProgress: 0
    };
  },
  
  onLoad() {
    // 设置文件传输回调
    bleManager.onFileListReceived((list) => {
      this.fileList = list;
    });
    
    bleManager.onFileInfoReceived((info) => {
      console.log('文件信息:', info);
    });
    
    bleManager.onFileTransferProgress((progress) => {
      this.downloadProgress = progress.progress;
    });
    
    bleManager.onFileTransferComplete((result) => {
      console.log('下载完成:', result.fileName);
      this.saveFile(result);
    });
  },
  
  methods: {
    async getFileList() {
      await bleManager.getRecordingFileList(20);
    },
    
    async downloadFile(file) {
      // 1. 获取文件信息
      await bleManager.requestRecordingFileInfo(file.timestamp);
      
      // 2. 等待一下
      await bleManager.delay(200);
      
      // 3. 开始下载
      await bleManager.startRecordingFileDownload(file.timestamp, 0);
    },
    
    saveFile(result) {
      // 保存到本地
      const fs = uni.getFileSystemManager();
      const filePath = `${wx.env.USER_DATA_PATH}/${result.fileName}`;
      fs.writeFileSync(filePath, result.data.buffer, 'binary');
      console.log('文件已保存:', filePath);
    }
  }
};
```

### 实时音频流

```javascript
import bleManager from './utils/bleManager.min.js';
import { OpusFrameParser, WXOpusDecoder, pcmToWav } from './utils/wxOpusDecoder.min.js';

export default {
  data() {
    return {
      isStreaming: false
    };
  },
  
  onLoad() {
    this.parser = new OpusFrameParser();
    this.decoder = null;
    
    // 设置音频流回调
    bleManager.onAudioStreamStartCallback = () => {
      this.isStreaming = true;
      console.log('音频流已开启');
    };
    
    bleManager.onAudioStreamDataCallback = (data) => {
      // 收集音频数据
      this.parser.append(data.data);
    };
    
    bleManager.onAudioStreamStopCallback = async (info) => {
      this.isStreaming = false;
      console.log('音频流已停止');
      
      // 处理音频数据
      await this.processAudio();
    };
  },
  
  methods: {
    async startStream() {
      // 初始化解码器
      this.decoder = new WXOpusDecoder(16000, 1);
      await this.decoder.init();
      
      // 清空缓冲区
      this.parser.clear();
      bleManager.clearAudioStreamBuffer();
      
      // 开始音频流
      await bleManager.startAudioStream();
    },
    
    async stopStream() {
      await bleManager.stopAudioStream();
    },
    
    async processAudio() {
      // 提取帧
      const frames = this.parser.extractFrames();
      
      // 解码
      const pcm = this.decoder.decodeFrames(frames);
      
      // 转换为 WAV
      const wavBuffer = pcmToWav(pcm, 16000, 1);
      
      // 保存
      const filePath = `${wx.env.USER_DATA_PATH}/stream_${Date.now()}.wav`;
      const fs = uni.getFileSystemManager();
      fs.writeFileSync(filePath, wavBuffer, 'binary');
      
      console.log('音频已保存:', filePath);
      
      // 释放解码器
      this.decoder.destroy();
    }
  }
};
```

---

## 注意事项

1. **初始化顺序**: 必须先调用 `initBluetoothAdapter()` 再进行其他操作
2. **连接超时**: 默认连接超时 10 秒，可通过 `options.timeout` 调整
3. **MTU 设置**: 连接成功后会自动尝试设置 MTU 为 512，失败则使用 180
4. **心跳机制**: 默认启用心跳，可通过 `options.enableHeartbeat` 关闭
5. **断开清理**: 断开连接后会自动清理状态，无需手动调用
6. **单例模式**: 推荐使用默认导出的 `bleManager` 单例

---

## 版本信息

- 版本: 1.0.0
- 支持平台: UniApp (微信小程序、APP)
- 依赖: CFDLink 协议、BLEFileTransfer 模块

