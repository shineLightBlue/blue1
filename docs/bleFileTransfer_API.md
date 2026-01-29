# BLE 文件传输与固件升级 SDK 开发文档

## 目录

1. [概述](#概述)
2. [安装与引入](#安装与引入)
3. [快速开始](#快速开始)
4. [录音文件传输 (0x8007)](#一录音文件传输-0x8007)
5. [实时音频流 (0x8008)](#二实时音频流-0x8008)
6. [DFU 固件升级 (CFDLink)](#三dfu-固件升级-cfdlink)
7. [工具函数](#四工具函数)
8. [协议说明](#五协议说明)
9. [注意事项](#六注意事项)
10. [版本历史](#七版本历史)

---

## 概述

本 SDK 包含两个核心模块：

| 模块 | 文件 | 功能 |
|------|------|------|
| **BLEFileTransfer** | `bleFileTransfer.min.js` | 录音文件传输 (0x8007) + 实时音频流 (0x8008) |
| **DFUManager** | `dfuManager.min.js` | 蓝牙 OTA 固件升级 (CFDLink 协议) |

### 功能特性

- ✅ 录音文件列表获取与下载
- ✅ 分包传输与丢包补发
- ✅ MD5 校验验证
- ✅ 实时音频流传输
- ✅ OTA 固件升级 (被动响应模式)
- ✅ 自动切片计算与对齐
- ✅ 升级进度回调

---

## 安装与引入

```javascript
// 文件传输模块
import BLEFileTransfer, { 
  PRIVATE_CMD, 
  AUDIO_STREAM_CMD, 
  FILE_ERROR,
  FILE_DATA_LEN,
  calculateCRC32,
  calculateMD5,
  timestampToFileName 
} from './utils/bleFileTransfer.min.js';

// DFU 升级模块
import DFUManager, { 
  DFU_STATE, 
  FILE_REQUEST_TYPE, 
  SLICE_ALIGN 
} from './utils/dfuManager.min.js';
```

---

## 快速开始

### 录音文件下载

```javascript
// 1. 创建实例
const fileTransfer = new BLEFileTransfer({
  mtu: 180,
  sendCallback: async (data) => await bleManager.writeData(data),
  onFileListReceived: (list) => console.log('文件列表:', list),
  onFileTransferComplete: (result) => console.log('下载完成:', result)
});

// 2. 获取文件列表
await sendToBLE(fileTransfer.getFileList(20));

// 3. 处理接收数据
fileTransfer.handleReceivedData(receivedData);
```

### 固件升级

```javascript
// 1. 创建实例
const dfuManager = new DFUManager(bleManager);

// 2. 设置回调
dfuManager.onProgress = (info) => console.log(`进度: ${info.progress}%`);
dfuManager.onComplete = () => console.log('升级成功!');
dfuManager.onError = (err) => console.error('升级失败:', err.message);

// 3. 开始升级
await dfuManager.startUpgrade(targetId, firmwareData, 'firmware.dfu');
```

---

## 一、录音文件传输 (0x8007)

### 1.1 构造函数

#### `new BLEFileTransfer(options)`

创建文件传输管理器实例。

**参数 options:**

| 参数名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `mtu` | `number` | `180` | BLE MTU 值 |
| `sendCallback` | `function` | `null` | 发送数据回调函数 |
| `onFileListReceived` | `function` | `null` | 文件列表接收回调 |
| `onFileInfoReceived` | `function` | `null` | 文件信息接收回调 |
| `onFileDataReceived` | `function` | `null` | 文件数据接收回调 |
| `onFileTransferComplete` | `function` | `null` | 文件传输完成回调 |
| `onFileTransferProgress` | `function` | `null` | 传输进度回调 |
| `onError` | `function` | `null` | 错误回调 |
| `onAudioStreamData` | `function` | `null` | 音频流数据回调 |
| `onAudioStreamStart` | `function` | `null` | 音频流开始回调 |
| `onAudioStreamStop` | `function` | `null` | 音频流停止回调 |

**示例:**

```javascript
const fileTransfer = new BLEFileTransfer({
  mtu: 180,
  sendCallback: async (data) => {
    await bleManager.writeCharacteristicValue(deviceId, serviceId, characteristicId, data.buffer);
  },
  onFileListReceived: (fileList) => {
    // fileList: [{timestamp, fileName, displayName}, ...]
    console.log('收到文件列表:', fileList);
  },
  onFileInfoReceived: (fileInfo) => {
    // fileInfo: {md5, fileSize, totalPackets, packetSize}
    console.log('文件信息:', fileInfo);
  },
  onFileTransferProgress: (progress) => {
    // progress: {received, total, progress, currentSeq, bytesReceived}
    console.log(`进度: ${progress.progress}%`);
  },
  onFileTransferComplete: (result) => {
    // result: {timestamp, fileName, fileSize, md5, expectedMd5, md5Verified, data, duration, speed}
    console.log('传输完成:', result.fileName);
    saveFile(result.data);
  },
  onError: (error) => {
    // error: {code, message}
    console.error('错误:', error.message);
  }
});
```

---

### 1.2 文件传输方法

#### `setMTU(mtu)`

设置 MTU 值。

| 参数 | 类型 | 说明 |
|------|------|------|
| `mtu` | `number` | MTU 值 |

```javascript
fileTransfer.setMTU(512);
```

---

#### `getFileList(maxCount)`

获取设备上的文件列表。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `maxCount` | `number` | `20` | 最大文件数量 (最大20) |

**返回值:** `Uint8Array` - 需要发送给设备的数据包

```javascript
const packet = fileTransfer.getFileList(20);
await sendToBLE(packet);
```

**回调数据 (onFileListReceived):**

```javascript
[
  {
    timestamp: 1703145600,           // Unix 时间戳
    fileName: "20231221_120000.ogg", // 文件名
    displayName: "20231221_120000"   // 显示名称
  },
  // ...
]
```

---

#### `requestFileInfo(fileTimestamp)`

请求指定文件的信息（MD5、大小、总包数）。

| 参数 | 类型 | 说明 |
|------|------|------|
| `fileTimestamp` | `number` | 文件时间戳 (4字节) |

**返回值:** `Uint8Array` - 需要发送给设备的数据包

```javascript
const packet = fileTransfer.requestFileInfo(1703145600);
await sendToBLE(packet);
```

**回调数据 (onFileInfoReceived):**

```javascript
{
  md5: "a1b2c3d4e5f6...",  // 32位 MD5 哈希
  fileSize: 102400,        // 文件大小 (bytes)
  totalPackets: 98,        // 总包数
  packetSize: 1045         // 每包数据大小
}
```

---

#### `startFileTransfer(fileTimestamp, startSeq)`

开始传输指定文件。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `fileTimestamp` | `number` | - | 文件时间戳 |
| `startSeq` | `number` | `0` | 起始包序号 |

**返回值:** `Uint8Array` - 需要发送给设备的数据包

```javascript
// 先获取文件信息
const infoPacket = fileTransfer.requestFileInfo(1703145600);
await sendToBLE(infoPacket);

// 等待文件信息回调后，开始传输
const transferPacket = fileTransfer.startFileTransfer(1703145600, 0);
await sendToBLE(transferPacket);
```

**回调数据 (onFileTransferProgress):**

```javascript
{
  received: 50,        // 已接收包数
  total: 98,           // 总包数
  progress: 51,        // 进度百分比
  currentSeq: 49,      // 当前包序号
  bytesReceived: 52250 // 已接收字节数
}
```

---

#### `requestResend(packetSeq)`

请求补发丢失的数据包。

| 参数 | 类型 | 说明 |
|------|------|------|
| `packetSeq` | `number` | 需要补发的包序号 |

**返回值:** `Uint8Array` - 需要发送给设备的数据包

```javascript
const packet = fileTransfer.requestResend(15);
await sendToBLE(packet);
```

---

#### `confirmFileReceived(fileTimestamp)`

确认文件接收成功，设备会删除该文件。

| 参数 | 类型 | 说明 |
|------|------|------|
| `fileTimestamp` | `number` | 文件时间戳 |

**返回值:** `Uint8Array` - 需要发送给设备的数据包

```javascript
const packet = fileTransfer.confirmFileReceived(1703145600);
await sendToBLE(packet);
```

---

#### `handleReceivedData(data)`

处理从蓝牙接收到的数据。**必须在收到蓝牙数据时调用此方法。**

| 参数 | 类型 | 说明 |
|------|------|------|
| `data` | `Uint8Array` | 接收到的蓝牙数据 |

```javascript
bleManager.onCharacteristicValueChange((data) => {
  fileTransfer.handleReceivedData(new Uint8Array(data));
});
```

---

#### `manualCompleteTransfer()`

手动完成传输。当设备没有发送传输完成通知时使用。

```javascript
fileTransfer.manualCompleteTransfer();
```

---

#### `checkMissingPackets()`

检查丢失的数据包。

**返回值:** `number` - 丢失的包数量

```javascript
const missingCount = fileTransfer.checkMissingPackets();
if (missingCount > 0) {
  console.log(`有 ${missingCount} 个包丢失`);
  await fileTransfer.requestMissingPackets();
}
```

---

#### `requestMissingPackets(batchSize, batchDelay)`

批量请求补发丢失的数据包。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `batchSize` | `number` | `10` | 每批请求的包数量 |
| `batchDelay` | `number` | `500` | 批次间延迟 (ms) |

```javascript
await fileTransfer.requestMissingPackets(10, 500);
```

---

#### `getProgress()`

获取当前传输进度。

**返回值:** `Object | null` - 进度信息

```javascript
const progress = fileTransfer.getProgress();
if (progress) {
  console.log(`已接收: ${progress.received}/${progress.total} (${progress.progress}%)`);
}
```

**返回数据结构:**

```javascript
{
  received: 50,         // 已接收包数
  total: 98,            // 总包数
  progress: 51,         // 进度百分比
  fileSize: 102400,     // 文件大小
  bytesReceived: 52250  // 已接收字节数
}
```

---

#### `reset()`

重置传输状态，清空缓冲区。

```javascript
fileTransfer.reset();
```

---

## 二、实时音频流 (0x8008)

### 2.1 音频流方法

#### `startAudioStream()`

开始实时音频流传输。

**返回值:** `Uint8Array` - 需要通过 `0x8008` 特征值发送的数据包

```javascript
const packet = fileTransfer.startAudioStream();
await sendToAudioCharacteristic(packet);
```

---

#### `stopAudioStream()`

停止音频流传输。

**返回值:** `Uint8Array` - 需要通过 `0x8008` 特征值发送的数据包

```javascript
const packet = fileTransfer.stopAudioStream();
await sendToAudioCharacteristic(packet);
```

---

#### `handleAudioStreamPacket(packet)`

处理音频流数据包。当从 `0x8008` 特征值收到数据时调用。

| 参数 | 类型 | 说明 |
|------|------|------|
| `packet` | `Uint8Array` | 音频流数据包 |

```javascript
bleManager.onAudioCharacteristicChange((data) => {
  fileTransfer.handleAudioStreamPacket(new Uint8Array(data));
});
```

**回调数据 (onAudioStreamData):**

```javascript
{
  data: Uint8Array,    // 音频数据
  bufferSize: 100,     // 缓冲区包数量
  totalBytes: 15000    // 总接收字节数
}
```

---

#### `getAudioStreamData()`

获取所有已接收的音频流数据。

**返回值:** `Uint8Array` - 合并后的音频数据

```javascript
const audioData = fileTransfer.getAudioStreamData();
```

---

#### `clearAudioStreamBuffer()`

清空音频流缓冲区。

```javascript
fileTransfer.clearAudioStreamBuffer();
```

---

#### `isAudioStreamActive()`

检查音频流是否正在传输。

**返回值:** `boolean`

```javascript
if (fileTransfer.isAudioStreamActive()) {
  console.log('音频流正在传输中');
}
```

---

## 三、DFU 固件升级 (CFDLink)

### 3.1 升级流程

DFU 采用**被动响应模式**，主机只主动发送进入 Bootloader 命令，其他都是响应设备请求：

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── 0x0008 REQ ────>       │  Step 1: 请求进入Bootloader
     │                              │
     │  <──── 0x0008 ACK ────       │  Step 2: Bootloader确认
     │                              │
     │  <──── 0x0009 REQ ────       │  Step 3: 设备请求文件信息
     │                              │
     │  ──── 0x0009 ACK ────>       │  响应: 文件大小/切片数
     │                              │
     │  <──── 0x000B REQ ────       │  Step 4: 设备请求切片数据
     │                              │
     │  ──── 0x000B ACK ────>       │  响应: 切片数据
     │         (循环...)            │
     │                              │
     │  <──── 0x000C REQ ────       │  Step 5: 设备请求完成确认
     │                              │
     │  ──── 0x000C ACK ────>       │  响应: 校验和
     │                              │
     │       ✓ 升级成功!            │
```

### 3.2 构造函数

#### `new DFUManager(bleManager)`

创建 DFU 升级管理器实例。

| 参数 | 类型 | 说明 |
|------|------|------|
| `bleManager` | `BLEManager` | 蓝牙管理器实例 |

```javascript
import DFUManager from './utils/dfuManager.min.js';

const dfuManager = new DFUManager(bleManager);
```

---

### 3.3 回调属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `onProgress` | `function` | 进度回调 |
| `onStateChange` | `function` | 状态变化回调 |
| `onComplete` | `function` | 升级完成回调 |
| `onError` | `function` | 错误回调 |
| `timeout` | `number` | 超时时间 (默认 30000ms) |

**回调数据结构:**

```javascript
// onProgress
{
  stage: 'transfer',      // 阶段
  current: 50,            // 当前切片
  total: 200,             // 总切片数
  progress: 25,           // 进度百分比
  message: '传输中...'    // 状态消息
}

// onStateChange
{
  state: 3,               // 状态码
  stateName: '传输中'     // 状态名称
}

// onComplete
{
  success: true,
  message: '固件升级成功'
}

// onError
{
  success: false,
  message: '操作超时'
}
```

---

### 3.4 DFU 方法

#### `startUpgrade(targetId, fileData, fileName)`

开始固件升级。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `targetId` | `Object` | - | 目标设备 ID {vid, pid, chid} |
| `fileData` | `ArrayBuffer/Uint8Array` | - | 固件文件数据 |
| `fileName` | `string` | `'update.dfu'` | 文件名 |

**返回值:** `Promise<void>`

```javascript
// 设置回调
dfuManager.onProgress = (info) => {
  console.log(`升级进度: ${info.progress}%`);
  console.log(`切片: ${info.current}/${info.total}`);
};

dfuManager.onStateChange = (info) => {
  console.log(`状态: ${info.stateName}`);
};

dfuManager.onComplete = (result) => {
  console.log('升级成功!');
  uni.showToast({ title: '升级成功', icon: 'success' });
};

dfuManager.onError = (error) => {
  console.error('升级失败:', error.message);
  uni.showToast({ title: error.message, icon: 'error' });
};

// 开始升级
const targetId = { vid: 2, pid: 0x001C, chid: 1 };
await dfuManager.startUpgrade(targetId, firmwareData, 'firmware.dfu');
```

---

#### `cancel()`

取消升级。

```javascript
dfuManager.cancel();
```

---

#### `calculateChecksum(data)`

计算固件校验和。

| 参数 | 类型 | 说明 |
|------|------|------|
| `data` | `Uint8Array` | 固件数据 |

**返回值:** `number` - 校验和

```javascript
const checksum = dfuManager.calculateChecksum(firmwareData);
console.log('校验和:', '0x' + checksum.toString(16).toUpperCase());
```

---

### 3.5 DFU 状态常量

```javascript
import { DFU_STATE } from './utils/dfuManager.min.js';

DFU_STATE = {
  IDLE: 0,            // 空闲
  ENTERING_BOOT: 1,   // 正在进入Bootloader
  WAITING_REQUEST: 2, // 等待设备请求
  TRANSFERRING: 3,    // 传输切片中
  VERIFYING: 4,       // 校验中
  SUCCESS: 5,         // 成功
  FAILED: 6           // 失败
}
```

---

### 3.6 文件类型常量

```javascript
import { FILE_REQUEST_TYPE } from './utils/dfuManager.min.js';

FILE_REQUEST_TYPE = {
  NORMAL: 0,      // 普通文件
  UPGRADE: 1,     // 升级文件
  ATTRIBUTE: 2,   // 属性描述文件
  MARK: 3         // 标记文件
}
```

---

### 3.7 切片对齐常量

```javascript
import { SLICE_ALIGN } from './utils/dfuManager.min.js';

SLICE_ALIGN = {
  BIT_8: 0,       // 8 bit 对齐
  BIT_16: 1,      // 16 bit 对齐
  BIT_32: 2,      // 32 bit 对齐
  BIT_64: 3,      // 64 bit 对齐
  BIT_128: 4,     // 128 bit 对齐
  BIT_256: 5,     // 256 bit 对齐
  BIT_512: 6,     // 512 bit 对齐 (默认)
  BIT_1024: 7     // 1024 bit 对齐
}
```

---

### 3.8 完整升级示例

```javascript
import bleManager from './utils/bleManager.min.js';
import DFUManager, { DFU_STATE } from './utils/dfuManager.min.js';

export default {
  data() {
    return {
      dfuManager: null,
      dfuProgress: 0,
      dfuState: 0,
      dfuStatusText: ''
    };
  },
  
  onLoad() {
    // 创建 DFU 管理器
    this.dfuManager = new DFUManager(bleManager);
    
    // 设置回调
    this.dfuManager.onProgress = (info) => {
      this.dfuProgress = info.progress;
      this.dfuStatusText = info.message;
    };
    
    this.dfuManager.onStateChange = (info) => {
      this.dfuState = info.state;
      console.log('DFU 状态:', info.stateName);
    };
    
    this.dfuManager.onComplete = () => {
      uni.showToast({ title: '升级成功!', icon: 'success' });
      // 设备会重启，需要重新连接
    };
    
    this.dfuManager.onError = (error) => {
      uni.showToast({ title: error.message, icon: 'error' });
    };
  },
  
  methods: {
    // 从服务器下载固件
    async downloadFirmware() {
      const res = await uni.downloadFile({
        url: 'https://your-server.com/firmware.dfu'
      });
      
      const fs = uni.getFileSystemManager();
      const data = fs.readFileSync(res.tempFilePath);
      return new Uint8Array(data);
    },
    
    // 开始升级
    async startUpgrade() {
      // 获取目标设备
      const devices = bleManager.getCFDLinkDevices();
      if (devices.length === 0) {
        uni.showToast({ title: '请先连接设备', icon: 'none' });
        return;
      }
      
      const targetId = devices[0].id;
      
      // 下载固件
      const firmwareData = await this.downloadFirmware();
      
      // 开始升级
      await this.dfuManager.startUpgrade(targetId, firmwareData, 'firmware.dfu');
    },
    
    // 取消升级
    cancelUpgrade() {
      this.dfuManager.cancel();
    }
  }
};
```

---

## 四、工具函数

### `calculateCRC32(data)`

计算数据的 CRC32 校验值。

| 参数 | 类型 | 说明 |
|------|------|------|
| `data` | `Uint8Array` | 数据 |

**返回值:** `number` - CRC32 值

```javascript
const crc = calculateCRC32(new Uint8Array([0x01, 0x02, 0x03]));
```

---

### `calculateMD5(data)`

计算数据的 MD5 哈希值。

| 参数 | 类型 | 说明 |
|------|------|------|
| `data` | `Uint8Array` | 数据 |

**返回值:** `string` - 32位十六进制 MD5 字符串

```javascript
const md5 = calculateMD5(fileData);
console.log('MD5:', md5);
```

---

### `timestampToFileName(timestamp)`

将 Unix 时间戳转换为文件名格式。

| 参数 | 类型 | 说明 |
|------|------|------|
| `timestamp` | `number` | Unix 时间戳 |

**返回值:** `string` - 格式化的文件名 (如 "20231221_120000")

```javascript
const fileName = timestampToFileName(1703145600);
// 返回: "20231221_120000"
```

---

## 五、协议说明

### 5.1 文件传输常量

```javascript
PRIVATE_CMD = {
  GET_FILE_LIST: 0x80,      // 获取文件列表
  REQUEST_FILE: 0x81,       // 请求文件传输
  START_TRANSFER: 0x82,     // 开始传输文件
  RESEND_DATA: 0x83,        // 请求数据补发
  TRANSFER_COMPLETE: 0x84,  // 传输完成
  FILE_RECEIVED: 0x85,      // 文件接收成功
  ERROR_REPORT: 0x90        // 错误上报
}

AUDIO_STREAM_CMD = {
  AUDIO_DATA: 0x70,         // 音频流数据
  AUDIO_STOP: 0x71          // 音频流停止
}

FILE_ERROR = {
  LIST_EMPTY: 1,            // 文件列表为空
  FILE_NOT_EXIST: 2,        // 文件不存在
  SEQ_ERROR: 3              // 序号错误
}

FILE_DATA_LEN = 1045        // 每包文件数据长度
```

### 5.2 文件传输协议 (0x8007)

| 命令 | 方向 | 说明 |
|------|------|------|
| 0x80 | APP→设备 | 获取文件列表 |
| 0x81 | APP→设备 | 请求文件信息 |
| 0x82 | APP→设备 | 开始传输文件 |
| 0x83 | APP→设备 | 请求数据补发 |
| 0x84 | 设备→APP | 传输完成通知 |
| 0x85 | APP→设备 | 确认接收成功 |
| 0x90 | 设备→APP | 错误上报 |

### 5.3 音频流协议 (0x8008)

| 命令 | 方向 | 说明 |
|------|------|------|
| 0x70 | 双向 | 音频流数据 |
| 0x71 | 设备→APP | 音频流停止 |

### 5.4 DFU 升级协议 (CFDLink)

| 消息ID | 方向 | 说明 |
|--------|------|------|
| 0x0008 | APP→设备 | 进入 Bootloader (REQ) |
| 0x0008 | 设备→APP | Bootloader 确认 (ACK) |
| 0x0009 | 设备→APP | 请求文件信息 (REQ) |
| 0x0009 | APP→设备 | 文件信息响应 (ACK) |
| 0x000B | 设备→APP | 请求切片数据 (REQ) |
| 0x000B | APP→设备 | 切片数据响应 (ACK) |
| 0x000C | 设备→APP | 传输完成请求 (REQ) |
| 0x000C | APP→设备 | 校验和确认 (ACK) |

---

## 六、注意事项

### 6.1 文件传输

1. **MTU 设置**: 建议在连接成功后调用 `setMTU()` 设置实际协商的 MTU 值
2. **数据接收**: 必须在蓝牙数据接收回调中调用 `handleReceivedData()` 方法
3. **丢包处理**: SDK 会自动检测丢包，但需要配置 `sendCallback` 才能自动补发
4. **MD5 校验**: 传输完成后会自动进行 MD5 校验，结果在 `onFileTransferComplete` 回调中
5. **文件确认**: 调用 `confirmFileReceived()` 后，设备会删除该文件

### 6.2 DFU 升级

1. **电量要求**: 升级前确保设备电量充足 (建议 > 30%)
2. **连接稳定**: 升级过程中请勿断开蓝牙连接
3. **心跳管理**: 升级期间会自动停止心跳，完成后自动恢复
4. **设备重启**: 升级成功后设备会自动重启，需要重新连接
5. **超时处理**: 默认超时 30 秒，可通过 `dfuManager.timeout` 调整
6. **取消升级**: 可随时调用 `cancel()` 取消升级

### 6.3 音频流

1. **特征值**: 音频流使用 `0x8008` 特征值，与文件传输 (`0x8007`) 不同
2. **缓冲管理**: 长时间录音时注意内存使用
3. **解码支持**: 需要配合 `wxOpusDecoder.min.js` 进行 Opus 解码

---

## 七、版本历史

### v1.1.0 (2025-12-26)

**新增功能:**
- ✅ DFU 固件升级模块 (`dfuManager.min.js`)
- ✅ 被动响应模式升级流程
- ✅ 自动切片计算与对齐
- ✅ 升级进度回调
- ✅ 升级状态管理

**优化改进:**
- ✅ 完善录音文件传输丢包补发
- ✅ 优化音频流缓冲管理
- ✅ 增强错误处理机制

### v1.0.0 (2025-12-22)

**初始版本:**
- 录音文件传输 (0x8007)
- 实时音频流 (0x8008)
- MD5 校验
- 丢包补发

---

**文档版本：** 1.1.0  
**更新日期：** 2025-12-26  
**作者：** CFDLink Team
