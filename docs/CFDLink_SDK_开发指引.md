# CFDLink SDK 开发指引

## 目录

1. [概述](#1-概述)
2. [快速开始](#2-快速开始)
3. [核心概念](#3-核心概念)
4. [API 参考](#4-api-参考)
5. [通信时序](#5-通信时序)
6. [消息格式](#6-消息格式)
7. [功能模块](#7-功能模块)
8. [错误处理](#8-错误处理)
9. [最佳实践](#9-最佳实践)
10. [常见问题](#10-常见问题)

---

## 1. 概述

### 1.1 简介

CFDLink SDK 是一套用于蓝牙低功耗 (BLE) 设备通信的 JavaScript 协议库，专为微信小程序和 UniApp 跨平台应用设计。

### 1.2 特性

- ✅ 完整的 CFDLink 协议实现
- ✅ 自动设备发现与心跳管理
- ✅ 支持属性读写、文件传输、透传等功能
- ✅ 残帧自动拼接
- ✅ 超时重传机制
- ✅ 兼容微信小程序 BLE API

### 1.3 版本信息

| 属性 | 值 |
|------|-----|
| 协议版本 | 1.10 |
| 最大消息长度 | 500 字节 |
| 支持平台 | 微信小程序、UniApp |

---

## 2. 快速开始

### 2.1 引入 SDK

```javascript
// ES6 模块导入
import CFDLink, { 
  FRAME_TYPE, 
  ACK_CODE, 
  MSG_ID 
} from './cfdlink.min.js';

// 或者导入所有模块
import * as CFDLinkSDK from './cfdlink.min.js';
```

### 2.2 初始化

```javascript
// 创建 CFDLink 实例
const cfdlink = new CFDLink({
  // 本机设备 ID（必填）
  chid: 1,        // 通道 ID
  vid: 0x0001,    // 厂商 ID
  pid: 0x001C,    // 产品 ID
  
  // 回调函数（可选）
  onMessage: (msg) => {
    console.log('收到消息:', msg);
  },
  onHeartbeat: (deviceId, heartbeat) => {
    console.log('设备心跳:', deviceId);
  },
  onDeviceLogin: (deviceId, info) => {
    console.log('设备上线:', deviceId);
  },
  onDeviceLogout: (deviceId) => {
    console.log('设备下线:', deviceId);
  },
  onError: (code, message) => {
    console.error('错误:', code, message);
  },
  sendCallback: (data) => {
    // 通过 BLE 发送数据
    sendBLEData(data);
  }
});

// 初始化协议栈
cfdlink.init();
```

### 2.3 基本使用流程

```javascript
// 1. 连接 BLE 设备后，开始心跳
cfdlink.startHeartbeat((data) => {
  sendBLEData(data);
});

// 2. 接收 BLE 数据时，传入协议栈解析
function onBLEDataReceived(buffer) {
  cfdlink.parseData(buffer);
}

// 3. 发送消息到设备
const targetDevice = { chid: 1, vid: 2, pid: 0x001C };
const message = cfdlink.getDeviceName(targetDevice);
sendBLEData(message);

// 4. 断开连接时，停止心跳
cfdlink.stopHeartbeat();
cfdlink.stopClock();
```

---

## 3. 核心概念

### 3.1 设备 ID

每个设备由三元组唯一标识：

```javascript
const deviceId = {
  chid: 1,      // 通道 ID (1 字节)
  vid: 0x0002,  // 厂商 ID (1 字节)
  pid: 0x001C   // 产品 ID (2 字节)
};
```

### 3.2 帧类型

| 类型 | 值 | 说明 |
|------|-----|------|
| REQ | 0 | 请求帧，需要对方回复 ACK |
| ACK | 1 | 应答帧，对 REQ 的回复 |
| DAT | 2 | 数据帧，不需要回复 |
| RESI | 3 | 残帧，用于大数据分片传输 |

### 3.3 消息 ID

常用消息 ID：

| 消息 | ID | 说明 |
|------|-----|------|
| HEARTBEAT | 0x0000 | 心跳包 |
| NAME | 0x0001 | 设备名称 |
| ATTRIBUTE_GET | 0x0003 | 获取属性 |
| ATTRIBUTE_SET | 0x0004 | 设置属性 |
| FILE_REQUEST | 0x0009 | 请求文件 |
| FILE_DATA | 0x000B | 文件数据 |
| ANYTHING | 0x0012 | 透传数据 |
| INFO | 0x0015 | 设备信息 |
| SN | 0x0017 | 序列号 |
| ALIAS | 0x0018 | 设备别名 |
| TIME | 0x001A | 时间同步 |
| SATTRIBUTE_SET | 0x001E | 简洁属性设置 |
| SATTRIBUTE_GET | 0x001F | 简洁属性获取 |

---

## 4. API 参考

### 4.1 CFDLink 类

#### 构造函数

```javascript
new CFDLink(options)
```

**参数：**

| 属性 | 类型 | 必填 | 说明 |
|------|------|------|------|
| chid | number | 是 | 本机通道 ID |
| vid | number | 是 | 本机厂商 ID |
| pid | number | 是 | 本机产品 ID |
| onMessage | function | 否 | 消息回调 |
| onHeartbeat | function | 否 | 心跳回调 |
| onDeviceLogin | function | 否 | 设备上线回调 |
| onDeviceLogout | function | 否 | 设备下线回调 |
| onError | function | 否 | 错误回调 |
| sendCallback | function | 否 | 发送数据回调 |

#### 核心方法

| 方法 | 说明 | 返回值 |
|------|------|--------|
| `init()` | 初始化协议栈 | void |
| `parseData(buffer)` | 解析接收的数据 | void |
| `buildMessage(msg)` | 构建消息帧 | ArrayBuffer |
| `startHeartbeat(callback)` | 开始心跳 | void |
| `stopHeartbeat()` | 停止心跳 | void |
| `getDeviceList()` | 获取在线设备列表 | Array |
| `registerHandler(msid, handler)` | 注册消息处理器 | void |

#### 便捷方法

| 方法 | 说明 | 返回值 |
|------|------|--------|
| `getDeviceName(targetId)` | 获取设备名称 | ArrayBuffer |
| `getDeviceVersion(targetId)` | 获取设备版本 | ArrayBuffer |
| `getDeviceSN(targetId)` | 获取设备 SN | ArrayBuffer |
| `setDeviceSN(targetId, sn)` | 设置设备 SN | ArrayBuffer |
| `getDeviceAlias(targetId)` | 获取设备别名 | ArrayBuffer |
| `setDeviceAlias(targetId, alias)` | 设置设备别名 | ArrayBuffer |
| `getDeviceInfo(targetId)` | 获取设备信息 | ArrayBuffer |
| `syncTime(targetId)` | 同步时间 | ArrayBuffer |
| `sendAnything(targetId, data)` | 发送透传数据 | ArrayBuffer |
| `sendAck(msg, ackCode, data)` | 发送 ACK 响应 | ArrayBuffer |

#### 静态方法

| 方法 | 说明 |
|------|------|
| `CFDLink.bufferToHex(buffer)` | ArrayBuffer 转十六进制字符串 |
| `CFDLink.hexToBuffer(hex)` | 十六进制字符串转 ArrayBuffer |
| `CFDLink.stringToBytes(str)` | 字符串转 Uint8Array |
| `CFDLink.bytesToString(bytes)` | Uint8Array 转字符串 |

### 4.2 子模块

#### sattribute - 简洁属性模块

```javascript
// 设置属性
cfdlink.sattribute.set(targetId, attId, data);

// 获取属性
cfdlink.sattribute.get(targetId, attId);

// 批量获取
cfdlink.sattribute.getAll(targetId, [1, 2, 3]);

// 订阅属性变化
cfdlink.sattribute.subscribe(targetId);

// 取消订阅
cfdlink.sattribute.unsubscribe(targetId);
```

#### attribute - 属性模块

```javascript
// 获取属性信息
cfdlink.attribute.getInfo(targetId);

// 获取属性项
cfdlink.attribute.getItem(targetId, [p1, p2, p3, p4]);

// 设置属性值
cfdlink.attribute.setValue(targetId, path, value);

// 订阅属性
cfdlink.attribute.subscribe(targetId, path, type, arg1, arg2);
```

#### file - 文件模块

```javascript
// 请求文件
cfdlink.file.requestFile(targetId, type, fileName, sliceSize);

// 请求数据包
cfdlink.file.requestData(targetId, index);

// 结束传输
cfdlink.file.endTransfer(targetId, ack, checksum);

// 获取文件列表
cfdlink.file.getFileList(targetId, dir);
```

#### anything - 透传模块

```javascript
// 发送二进制数据
cfdlink.anything.send(targetId, uint8Array);

// 发送字符串
cfdlink.anything.sendString(targetId, "Hello");
```

---

## 5. 通信时序

### 5.1 设备发现时序

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── BLE 连接建立 ────>     │
     │                              │
     │  <──── 心跳包 (DAT) ────     │
     │                              │
     │  ──── 心跳包 (DAT) ────>     │
     │                              │
     │  <──── 心跳包 (DAT) ────     │
     │         (持续交换)            │
     │                              │
```

**说明：**
- BLE 连接成功后，设备会主动发送心跳包
- APP 收到心跳后，触发 `onDeviceLogin` 回调
- 心跳间隔由设备端配置，通常为 1 秒
- 超过 3 个心跳周期未收到心跳，判定设备离线

### 5.2 请求-应答时序

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── REQ (请求) ────>       │
     │                              │
     │  <──── ACK (应答) ────       │
     │                              │
```

**重要：**
- REQ 帧必须等待 ACK 响应
- 超时时间：1000ms
- 超时后触发 `onError` 回调

### 5.3 属性订阅时序

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── 订阅请求 (REQ) ────>   │
     │                              │
     │  <──── 订阅确认 (ACK) ────   │
     │                              │
     │  <──── 数据推送 (DAT) ────   │
     │         (属性变化时)          │
     │  <──── 数据推送 (DAT) ────   │
     │                              │
     │  ──── 取消订阅 (REQ) ────>   │
     │                              │
     │  <──── 确认 (ACK) ────       │
     │                              │
```

### 5.4 文件传输时序

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── 请求文件 (REQ) ────>   │
     │                              │
     │  <──── 文件信息 (ACK) ────   │
     │       (大小、分片数等)        │
     │                              │
     │  ──── 请求数据包0 (REQ) ──>  │
     │                              │
     │  <──── 数据包0 (ACK) ────    │
     │                              │
     │  ──── 请求数据包1 (REQ) ──>  │
     │                              │
     │  <──── 数据包1 (ACK) ────    │
     │         ...                  │
     │                              │
     │  ──── 结束传输 (REQ) ────>   │
     │                              │
     │  <──── 确认 (ACK) ────       │
     │                              │
```

### 5.5 大数据分片时序（残帧）

当数据超过 MTU 限制时，使用残帧机制：

```
┌─────────┐                    ┌─────────┐
│   APP   │                    │  设备   │
└────┬────┘                    └────┬────┘
     │                              │
     │  <──── 残帧1 (RESI) ────     │
     │                              │
     │  <──── 残帧2 (RESI) ────     │
     │                              │
     │  <──── 完整帧 (DAT) ────     │
     │       (SDK 自动拼接)          │
     │                              │
```

---

## 6. 消息格式

### 6.1 帧结构

```
┌──────┬──────┬──────┬──────┬──────┬──────┬──────┬──────┬─────────┬──────┐
│ SOF  │ VER  │ LEN  │ SEQ  │ SRC  │ DST  │ MSID │ DATA │ PAYLOAD │ CHK  │
│ 1B   │ 1B   │ 2B   │ 2B   │ 4B   │ 4B   │ 2B   │ ...  │   ...   │ 1B   │
└──────┴──────┴──────┴──────┴──────┴──────┴──────┴──────┴─────────┴──────┘
```

| 字段 | 长度 | 说明 |
|------|------|------|
| SOF | 1 | 帧起始符，固定 0x55 |
| VER/TYPE | 1 | 高4位：版本号，低4位：帧类型 |
| LEN | 2 | Payload 长度（小端序） |
| SEQ | 2 | 序列号（小端序） |
| SRC | 4 | 源设备 ID (chid + vid + pid) |
| DST | 4 | 目标设备 ID |
| MSID | 2 | 消息 ID（小端序） |
| PAYLOAD | N | 消息数据 |
| CHK | 1 | 校验和（所有字节之和 & 0xFF） |

### 6.2 示例

获取设备名称请求：

```
55 10 00 00 01 00 01 01 1C 00 01 02 1C 00 01 00 91
│  │  │     │     │           │           │     │
│  │  │     │     │           │           │     └─ 校验和
│  │  │     │     │           │           └─ MSID = 0x0001 (NAME)
│  │  │     │     │           └─ DST = {chid:1, vid:2, pid:0x001C}
│  │  │     │     └─ SRC = {chid:1, vid:1, pid:0x001C}
│  │  │     └─ SEQ = 1
│  │  └─ LEN = 0
│  └─ VER=1, TYPE=0 (REQ)
└─ SOF = 0x55
```

---

## 7. 功能模块

### 7.1 心跳管理

```javascript
// 启动心跳（连接成功后调用）
cfdlink.startHeartbeat((data) => {
  // 通过 BLE 发送心跳数据
  wx.writeBLECharacteristicValue({
    deviceId: deviceId,
    serviceId: serviceId,
    characteristicId: writeCharId,
    value: data
  });
});

// 处理设备心跳
cfdlink.onHeartbeat = (deviceId, heartbeat) => {
  console.log('设备状态:', heartbeat.state);
  console.log('运行时间:', heartbeat.runTime);
  console.log('版本:', heartbeat.mVersion + '.' + heartbeat.sVersion);
};

// 停止心跳（断开连接时调用）
cfdlink.stopHeartbeat();
```

### 7.2 属性读写

```javascript
// 读取简洁属性
const msg = cfdlink.sattribute.get(targetId, 0x01);
sendBLEData(msg);

// 处理响应
cfdlink.registerHandler(MSG_ID.SATTRIBUTE_GET, (msg) => {
  const result = cfdlink.sattribute.handleMessage(msg);
  if (result.ack === ACK_CODE.SUCCESS) {
    console.log('属性值:', result.data);
  }
});

// 设置属性
const value = new Uint8Array([0x01, 0x02, 0x03]);
const setMsg = cfdlink.sattribute.set(targetId, 0x01, value);
sendBLEData(setMsg);
```

### 7.3 透传通信

```javascript
// 发送自定义数据
const customData = new Uint8Array([0xAA, 0xBB, 0xCC]);
const msg = cfdlink.sendAnything(targetId, customData);
sendBLEData(msg);

// 接收透传数据
cfdlink.registerHandler(MSG_ID.ANYTHING, (msg) => {
  console.log('收到透传数据:', msg.payload);
});
```

### 7.4 时间同步

```javascript
// 同步时间到设备
const msg = cfdlink.syncTime(targetId);
sendBLEData(msg);
```

### 7.5 设备信息

```javascript
// 获取设备 SN
const snMsg = cfdlink.getDeviceSN(targetId);
sendBLEData(snMsg);

// 获取设备别名
const aliasMsg = cfdlink.getDeviceAlias(targetId);
sendBLEData(aliasMsg);

// 设置设备别名
const setAliasMsg = cfdlink.setDeviceAlias(targetId, "我的设备");
sendBLEData(setAliasMsg);
```

---

## 8. 错误处理

### 8.1 ACK 错误码

| 错误码 | 名称 | 说明 |
|--------|------|------|
| 0 | SUCCESS | 成功 |
| 1 | FAIL | 失败 |
| 2 | HARDWARE_ERROR | 硬件错误 |
| 3 | NO_COMMAND | 命令不支持 |
| 4 | ARG_ERROR | 参数错误 |
| 5 | SYSTEM_ERROR | 系统错误 |
| 6 | NO_SD | 无 SD 卡 |
| 7 | SD_FULL | SD 卡已满 |
| 20 | TIME_OUT | 操作超时 |

### 8.2 错误处理示例

```javascript
// 注册错误回调
cfdlink.onError = (code, message) => {
  switch (code) {
    case 'CHECK_ERROR':
      console.error('数据校验失败');
      break;
    case 'RLEN_ERROR':
      console.error('消息长度超限');
      break;
    default:
      console.error('未知错误:', code, message);
  }
};

// 处理 ACK 响应
cfdlink.registerHandler(MSG_ID.SATTRIBUTE_SET, (msg) => {
  if (msg.type === FRAME_TYPE.ACK) {
    const ackCode = msg.payload[0];
    if (ackCode !== ACK_CODE.SUCCESS) {
      console.error('设置失败, 错误码:', ackCode);
    }
  }
});
```

---

## 9. 最佳实践

### 9.1 BLE 数据收发

```javascript
// 微信小程序 BLE 发送
function sendBLEData(data) {
  const buffer = data instanceof ArrayBuffer ? data : data.buffer;
  
  wx.writeBLECharacteristicValue({
    deviceId: connectedDeviceId,
    serviceId: serviceId,
    characteristicId: writeCharacteristicId,
    value: buffer,
    success: () => {
      console.log('发送成功');
    },
    fail: (err) => {
      console.error('发送失败:', err);
    }
  });
}

// 监听 BLE 数据
wx.onBLECharacteristicValueChange((res) => {
  // 传入 CFDLink 解析
  cfdlink.parseData(res.value);
});
```

### 9.2 连接状态管理

```javascript
let isConnected = false;

// 连接成功
function onConnected() {
  isConnected = true;
  cfdlink.init();
  cfdlink.startHeartbeat(sendBLEData);
}

// 断开连接
function onDisconnected() {
  isConnected = false;
  cfdlink.stopHeartbeat();
  cfdlink.stopClock();
}

// 发送前检查连接状态
function safeSend(data) {
  if (!isConnected) {
    console.warn('设备未连接');
    return false;
  }
  sendBLEData(data);
  return true;
}
```

### 9.3 消息队列（推荐）

```javascript
class MessageQueue {
  constructor(sendFn, interval = 50) {
    this.queue = [];
    this.sendFn = sendFn;
    this.interval = interval;
    this.timer = null;
  }
  
  add(data) {
    this.queue.push(data);
    this.startTimer();
  }
  
  startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.queue.length > 0) {
        const data = this.queue.shift();
        this.sendFn(data);
      } else {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, this.interval);
  }
}

// 使用
const msgQueue = new MessageQueue(sendBLEData, 50);
msgQueue.add(cfdlink.getDeviceName(targetId));
msgQueue.add(cfdlink.getDeviceSN(targetId));
```

---

## 10. 常见问题

### Q1: 为什么收不到设备心跳？

**可能原因：**
1. BLE 通知未启用
2. 特征值 UUID 不正确
3. 设备未正常运行

**解决方案：**
```javascript
// 确保启用通知
wx.notifyBLECharacteristicValueChange({
  deviceId: deviceId,
  serviceId: serviceId,
  characteristicId: notifyCharacteristicId,
  state: true
});
```

### Q2: 消息发送后没有响应？

**检查项：**
1. 目标设备 ID 是否正确
2. 消息 ID 是否支持
3. BLE MTU 是否足够

**调试方法：**
```javascript
// 打印发送的原始数据
const msg = cfdlink.getDeviceName(targetId);
console.log('发送:', CFDLink.bufferToHex(msg));
```

### Q3: 设备频繁上下线？

**原因：** 心跳超时阈值过短

**解决方案：**
- 检查 BLE 连接稳定性
- 确保心跳发送间隔正确
- 检查设备端心跳配置

### Q4: 大数据传输失败？

**原因：** 单次传输超过 MTU 限制

**解决方案：**
- 使用文件传输模块
- 数据分片发送
- 调整 BLE MTU（如支持）

---

## 附录

### A. 导出模块列表

```javascript
export {
  CFDLink,           // 主协议类
  FRAME_TYPE,        // 帧类型常量
  ACK_CODE,          // ACK 错误码
  MSG_ID,            // 消息 ID
  CFDL_MSG_LEN,      // 最大消息长度
  CFDL_VERSION_M,    // 主版本号
  CFDL_VERSION_S,    // 次版本号
  CFTypeConverter,   // 数据类型转换工具
  RouteNode,         // 路由节点类
  SAttributeModule,  // 简洁属性模块
  AttributeModule,   // 属性模块
  AnythingModule,    // 透传模块
  FileModule,        // 文件模块
  KeyModule,         // 按键模块
  TimeModule,        // 时间模块
  AliasModule,       // 别名模块
  InfoModule,        // 信息模块
  LoginModule        // 登录模块
};
```

### B. 完整示例代码

```javascript
import CFDLink, { FRAME_TYPE, ACK_CODE, MSG_ID } from './cfdlink.min.js';

class BLEManager {
  constructor() {
    this.cfdlink = null;
    this.deviceId = null;
    this.serviceId = null;
    this.writeCharId = null;
    this.notifyCharId = null;
  }
  
  init() {
    this.cfdlink = new CFDLink({
      chid: 1,
      vid: 0x0001,
      pid: 0x001C,
      onMessage: this.onMessage.bind(this),
      onDeviceLogin: this.onDeviceLogin.bind(this),
      onDeviceLogout: this.onDeviceLogout.bind(this),
      onError: this.onError.bind(this),
      sendCallback: this.sendData.bind(this)
    });
    
    this.cfdlink.init();
  }
  
  connect(deviceId) {
    // BLE 连接逻辑...
    this.cfdlink.startHeartbeat(this.sendData.bind(this));
  }
  
  disconnect() {
    this.cfdlink.stopHeartbeat();
    this.cfdlink.stopClock();
    // BLE 断开逻辑...
  }
  
  sendData(data) {
    if (!this.deviceId) return;
    
    wx.writeBLECharacteristicValue({
      deviceId: this.deviceId,
      serviceId: this.serviceId,
      characteristicId: this.writeCharId,
      value: data
    });
  }
  
  onBLEData(buffer) {
    this.cfdlink.parseData(buffer);
  }
  
  onMessage(msg) {
    console.log('收到消息:', msg.msid, msg.payload);
  }
  
  onDeviceLogin(deviceId, info) {
    console.log('设备上线:', deviceId);
  }
  
  onDeviceLogout(deviceId) {
    console.log('设备下线:', deviceId);
  }
  
  onError(code, message) {
    console.error('错误:', code, message);
  }
}

export default new BLEManager();
```

---

**文档版本：** 1.0  
**更新日期：** 2025-12-22  
**作者：** CFDLink Team








