# WXOpusDecoder SDK 开发文档

## 概述

`wxOpusDecoder.min.js` 是微信小程序专用的 Opus 解码器，基于 WXWebAssembly 实现。可以将 Opus 编码的音频数据解码为 PCM 格式，并支持转换为 WAV 文件播放。

### 功能特性

- ✅ Opus 音频解码 (基于 WXWebAssembly)
- ✅ BLE 音频帧解析 (OpusFrameParser)
- ✅ PCM 转 WAV 格式
- ✅ 支持批量解码和单帧解码

### 基础库要求

> **最低版本**: 微信基础库 v2.13.0 及以上

---

## 安装与引入

```javascript
// ES Module 方式
import WXOpusDecoder, { 
  OpusFrameParser, 
  pcmToWav, 
  loadWasm,
  isWXWebAssemblySupported,
  OPUS_CONFIG 
} from './utils/wxOpusDecoder.min.js';
```

### 前置要求

1. 将 `opus.wasm` 文件放置在小程序的 `/static/` 目录下
2. 确保微信基础库版本 >= 2.13.0
3. 在 `app.json` 中配置 WASM 支持（如需要）

---

## 快速开始

```javascript
import WXOpusDecoder, { OpusFrameParser, pcmToWav } from './utils/wxOpusDecoder.min.js';

// 1. 创建解析器和解码器
const parser = new OpusFrameParser();
const decoder = new WXOpusDecoder(16000, 1);

// 2. 初始化解码器
await decoder.init();

// 3. 追加 BLE 接收的数据
parser.append(bleAudioData);

// 4. 提取帧并解码
const frames = parser.extractFrames();
const pcm = decoder.decodeFrames(frames);

// 5. 转换为 WAV 并保存
const wavBuffer = pcmToWav(pcm, 16000, 1);
const fs = wx.getFileSystemManager();
fs.writeFileSync(`${wx.env.USER_DATA_PATH}/audio.wav`, wavBuffer, 'binary');

// 6. 释放资源
decoder.destroy();
```

---

## API 参考

### 常量

#### `OPUS_CONFIG`

Opus 配置常量。

```javascript
const OPUS_CONFIG = {
  sampleRate: 16000,  // 采样率
  channels: 1,        // 声道数
  frameSize: 960      // 最大帧大小 (60ms @ 16kHz)
};
```

---

### 工具函数

#### `isWXWebAssemblySupported()`

检查 WXWebAssembly 是否可用。

**返回值:** `boolean`

```javascript
if (isWXWebAssemblySupported()) {
  console.log('支持 WXWebAssembly');
} else {
  console.log('不支持 WXWebAssembly，请升级微信');
}
```

---

#### `loadWasm()`

手动加载 WASM 模块（通常不需要手动调用，解码器初始化时会自动加载）。

**返回值:** `Promise<Object>` - WASM 模块

```javascript
try {
  const module = await loadWasm();
  console.log('WASM 加载成功');
} catch (e) {
  console.error('WASM 加载失败:', e);
}
```

---

#### `pcmToWav(pcmData, sampleRate, channels)`

将 PCM 数据转换为 WAV 格式。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `pcmData` | `Int16Array` | - | PCM 数据 |
| `sampleRate` | `number` | `16000` | 采样率 |
| `channels` | `number` | `1` | 声道数 |

**返回值:** `ArrayBuffer` - WAV 文件数据

```javascript
const wavBuffer = pcmToWav(pcmData, 16000, 1);

// 保存为文件
const fs = wx.getFileSystemManager();
fs.writeFileSync(
  `${wx.env.USER_DATA_PATH}/audio.wav`,
  wavBuffer,
  'binary'
);
```

---

### WXOpusDecoder 类

Opus 解码器主类。

#### 构造函数

```javascript
new WXOpusDecoder(sampleRate, channels)
```

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `sampleRate` | `number` | `16000` | 采样率 |
| `channels` | `number` | `1` | 声道数 |

```javascript
const decoder = new WXOpusDecoder(16000, 1);
```

---

#### `init()`

初始化解码器。**必须在解码前调用。**

**返回值:** `Promise<boolean>` - 是否初始化成功

```javascript
const decoder = new WXOpusDecoder(16000, 1);
const success = await decoder.init();

if (success) {
  console.log('解码器初始化成功');
} else {
  console.error('解码器初始化失败');
}
```

---

#### `decode(opusData)`

解码单个 Opus 帧。

| 参数 | 类型 | 说明 |
|------|------|------|
| `opusData` | `Uint8Array` | Opus 编码数据 |

**返回值:** `Int16Array | null` - PCM 数据，解码失败返回 null

```javascript
const opusFrame = new Uint8Array([...]);
const pcm = decoder.decode(opusFrame);

if (pcm) {
  console.log('解码成功，样本数:', pcm.length);
}
```

---

#### `decodeFrames(frames)`

批量解码多个 Opus 帧。

| 参数 | 类型 | 说明 |
|------|------|------|
| `frames` | `Array<Uint8Array>` | Opus 帧数组 |

**返回值:** `Int16Array` - 合并后的 PCM 数据

```javascript
const frames = [
  new Uint8Array([...]),  // 帧1
  new Uint8Array([...]),  // 帧2
  new Uint8Array([...])   // 帧3
];

const pcm = decoder.decodeFrames(frames);
console.log('总样本数:', pcm.length);
```

---

#### `destroy()`

释放解码器资源。**使用完毕后必须调用。**

```javascript
decoder.destroy();
```

---

#### 属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `isReady` | `boolean` | 解码器是否已初始化 |
| `sampleRate` | `number` | 采样率 |
| `channels` | `number` | 声道数 |
| `frameSize` | `number` | 默认帧大小 (20ms) |
| `maxFrameSize` | `number` | 最大帧大小 (120ms) |

---

### OpusFrameParser 类

Opus 帧解析器，从 BLE 原始数据中提取 Opus 帧。

#### 数据格式说明

BLE 0x8008 协议数据格式：
- 每个 BLE payload 160 字节，包含 4 个帧
- 每帧固定 40 字节

帧格式 (40 字节)：
- `4B 41 [index] [opus_data...] [00 padding...]` - KA 标记
- `4B [index] [opus_data...] [00 padding...]` - K 标记
- `[opus_data...] [00 padding...]` - 无标记

---

#### 构造函数

```javascript
const parser = new OpusFrameParser();
```

---

#### `append(data)`

追加数据到解析缓冲区。

| 参数 | 类型 | 说明 |
|------|------|------|
| `data` | `Uint8Array` | BLE 接收的数据 |

```javascript
// 每次收到 BLE 数据时追加
parser.append(bleData);
```

---

#### `extractFrames()`

提取所有 Opus 帧。

**返回值:** `Array<Uint8Array>` - Opus 帧数组

```javascript
const frames = parser.extractFrames();
console.log('提取到', frames.length, '个帧');
```

---

#### `clear()`

清空解析缓冲区。

```javascript
parser.clear();
```

---

## 完整使用示例

### 基础解码流程

```javascript
import WXOpusDecoder, { 
  OpusFrameParser, 
  pcmToWav,
  isWXWebAssemblySupported 
} from './utils/wxOpusDecoder.min.js';

class AudioProcessor {
  constructor() {
    this.decoder = null;
    this.parser = new OpusFrameParser();
  }
  
  async init() {
    // 检查支持
    if (!isWXWebAssemblySupported()) {
      throw new Error('当前微信版本不支持 WXWebAssembly');
    }
    
    // 初始化解码器
    this.decoder = new WXOpusDecoder(16000, 1);
    const success = await this.decoder.init();
    
    if (!success) {
      throw new Error('解码器初始化失败');
    }
    
    console.log('音频处理器初始化成功');
  }
  
  // 处理 BLE 音频数据
  onAudioData(bleData) {
    // 追加到解析器
    this.parser.append(new Uint8Array(bleData));
  }
  
  // 解码并生成 WAV
  async processAndSave() {
    // 提取帧
    const frames = this.parser.extractFrames();
    console.log('提取到', frames.length, '个帧');
    
    if (frames.length === 0) {
      return null;
    }
    
    // 解码
    const pcm = this.decoder.decodeFrames(frames);
    console.log('解码完成，样本数:', pcm.length);
    
    // 转换为 WAV
    const wavBuffer = pcmToWav(pcm, 16000, 1);
    
    // 保存文件
    const filePath = `${wx.env.USER_DATA_PATH}/recording_${Date.now()}.wav`;
    const fs = wx.getFileSystemManager();
    fs.writeFileSync(filePath, wavBuffer, 'binary');
    
    console.log('WAV 文件已保存:', filePath);
    return filePath;
  }
  
  // 释放资源
  destroy() {
    if (this.decoder) {
      this.decoder.destroy();
      this.decoder = null;
    }
    this.parser.clear();
  }
}

// 使用示例
const processor = new AudioProcessor();

// 初始化
await processor.init();

// 监听 BLE 音频数据
bleManager.onAudioStreamData((data) => {
  processor.onAudioData(data);
});

// 音频流结束后处理
bleManager.onAudioStreamStop(async () => {
  const wavPath = await processor.processAndSave();
  
  // 播放 WAV
  if (wavPath) {
    const audio = wx.createInnerAudioContext();
    audio.src = wavPath;
    audio.play();
  }
  
  // 释放资源
  processor.destroy();
});
```

### 实时解码示例

```javascript
import WXOpusDecoder from './utils/wxOpusDecoder.min.js';

class RealtimeDecoder {
  constructor() {
    this.decoder = null;
    this.pcmBuffer = [];
  }
  
  async init() {
    this.decoder = new WXOpusDecoder(16000, 1);
    await this.decoder.init();
  }
  
  // 实时解码单帧
  decodeFrame(opusFrame) {
    if (!this.decoder || !this.decoder.isReady) {
      return null;
    }
    
    const pcm = this.decoder.decode(opusFrame);
    if (pcm) {
      this.pcmBuffer.push(pcm);
    }
    return pcm;
  }
  
  // 获取所有 PCM 数据
  getAllPCM() {
    if (this.pcmBuffer.length === 0) {
      return new Int16Array(0);
    }
    
    const totalLength = this.pcmBuffer.reduce((sum, buf) => sum + buf.length, 0);
    const result = new Int16Array(totalLength);
    let offset = 0;
    
    for (const buf of this.pcmBuffer) {
      result.set(buf, offset);
      offset += buf.length;
    }
    
    return result;
  }
  
  destroy() {
    if (this.decoder) {
      this.decoder.destroy();
    }
    this.pcmBuffer = [];
  }
}
```

---

## 注意事项

1. **基础库版本**: 需要微信基础库 v2.13.0 及以上
2. **WASM 文件**: 必须将 `opus.wasm` 放置在 `/static/` 目录
3. **内存管理**: 使用完毕后必须调用 `destroy()` 释放资源
4. **初始化**: 解码前必须调用 `init()` 并等待完成
5. **错误处理**: 解码失败会返回 null，需要做好错误处理

### 帧格式

设备发送的 Opus 数据帧格式：
- 帧头标记: `0x4B 0x41` (KA)
- 每帧固定 40 字节
- 每 160 字节包含 4 个帧

### Opus 编码参数

| 参数 | 值 | 说明 |
|------|-----|------|
| 采样率 | 16000 Hz | 16kHz |
| 声道数 | 1 | 单声道 |
| 帧大小 | 320 样本 | 20ms @ 16kHz |

---

## 版本信息

- 版本: 1.1.0
- 更新日期: 2025-12-26
- Opus 采样率: 16000 Hz
- Opus 声道数: 1 (单声道)
- 帧时长: 20ms

---

**文档版本：** 1.1.0  
**更新日期：** 2025-12-26  
**作者：** CFDLink Team
