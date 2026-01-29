# UniApp CFDLink BLE 项目

本项目将 CFDLink 蓝牙协议完整转换为 JavaScript 实现，用于 UniApp 框架开发微信小程序蓝牙功能。

## 项目结构

```
uniapp-ble/
├── utils/
│   ├── cfdlink.js      # CFDLink 协议完整实现
│   └── bleManager.js   # BLE 蓝牙管理器
├── pages/
│   └── index/
│       └── index.vue   # 测试页面
├── App.vue             # 应用入口
├── main.js             # 主入口
├── manifest.json       # 项目配置
├── pages.json          # 页面配置
└── package.json        # 依赖配置
```

## CFDLink 协议模块实现

### 已实现的模块

| 模块 | 源文件 | 消息ID | 功能描述 |
|------|--------|--------|----------|
| 心跳 | cfdl_route.c | 0x0000 | 设备发现、状态维护 |
| 设备名 | cfdl_name.c | 0x0001 | 获取设备名称 |
| 属性 | cfdl_attribute.c | 0x0002-0x0007, 0x0011, 0x0013 | 复杂属性管理 |
| 文件传输 | cfdl_file.c | 0x0008-0x000C, 0x000F, 0x0019, 0x0023 | 文件上传下载 |
| 版本 | cfdl_version.c | 0x0010 | 获取设备版本 |
| 透传 | cfdl_anything.c | 0x0012 | 任意数据透传 |
| 按键 | cfdl_key.c | 0x0016 | 按键事件 |
| SN | cfdl_sn.c | 0x0017 | 序列号管理 |
| 时间 | cfdl_time.c | 0x001A | 时间同步 |
| 简洁属性 | cfdl_sattribute.c | 0x001E-0x0022 | 简化属性操作 |

### 帧类型

```javascript
const FRAME_TYPE = {
  REQ: 0,   // 请求帧
  ACK: 1,   // 应答帧
  DAT: 2,   // 数据帧
  RESI: 3   // 残帧
};
```

### 消息格式

```
| 字段 | 长度 | 说明 |
|------|------|------|
| Start | 1 | 固定 0x55 |
| Type | 1 | 高4位:版本 低4位:帧类型 |
| Len | 2 | Payload 长度 (小端) |
| Seq | 2 | 序列号 (小端) |
| Src | 4 | 源设备ID (CHID+VID+PID) |
| Dst | 4 | 目标设备ID |
| MSID | 2 | 消息ID (小端) |
| Payload | N | 数据负载 |
| Check | 1 | 校验和 |
```

## 快速开始

### 1. 安装依赖

```bash
cd uniapp-ble
npm install
```

### 2. 运行项目

**微信小程序:**
```bash
npm run dev:mp-weixin
```
然后用微信开发者工具打开 `dist/dev/mp-weixin` 目录。

**H5 (仅用于UI预览，蓝牙功能需真机):**
```bash
npm run dev:h5
```

### 3. 配置 AppID

编辑 `manifest.json`，在 `mp-weixin.appid` 填入你的小程序 AppID。

## API 使用示例

### 初始化

```javascript
import bleManager from '@/utils/bleManager.min.js';
import { FRAME_TYPE, ACK_CODE, MSG_ID } from '@/utils/cfdlink.min.js';

// 初始化蓝牙适配器
await bleManager.initBluetoothAdapter();

// 扫描设备
await bleManager.startDeviceDiscovery();

// 连接设备
await bleManager.connect(deviceId);
```

### 设置回调

```javascript
// CFDLink 消息回调
bleManager.onCFDLinkMessage((msg) => {
  console.log('收到消息:', msg);
  console.log('消息ID:', msg.msid);
  console.log('帧类型:', msg.type);
  console.log('源设备:', msg.src);
  console.log('数据:', msg.payload);
});

// 原始数据回调
bleManager.onDataReceived((value) => {
  console.log('原始数据:', new Uint8Array(value));
});
```

### 发送命令

```javascript
// 目标设备ID
const targetId = { vid: 1, pid: 1, chid: 0 };

// 获取设备名
await bleManager.getDeviceName(targetId);

// 获取版本
await bleManager.getDeviceVersion(targetId);

// 获取 SN
await bleManager.getDeviceSN(targetId);

// 同步时间
await bleManager.syncTime(targetId);
```

### 简洁属性操作

```javascript
// 获取单个属性
await bleManager.getSAttribute(targetId, 0); // 属性ID=0

// 设置属性
const data = new Uint8Array([0x01, 0x02, 0x03]);
await bleManager.setSAttribute(targetId, 0, data);

// 获取全部属性
await bleManager.getSAttributeAll(targetId);

// 订阅属性变化
await bleManager.subscribeSAttribute(targetId);
```

### 透传数据

```javascript
// 发送任意数据
const data = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
await bleManager.sendAnything(targetId, data);
```

### 直接使用 CFDLink 实例

```javascript
const cfdlink = bleManager.getCFDLink();

// 构建自定义消息
const msgBuffer = cfdlink.buildMessage({
  type: FRAME_TYPE.REQ,
  dst: targetId,
  msid: 0x0001, // 设备名
  payload: null
});

// 发送消息
await bleManager.sendCFDLinkMessage(msgBuffer);

// 获取已发现的 CFDLink 设备列表
const devices = cfdlink.getDeviceList();
```

## 注意事项

### 1. 蓝牙服务 UUID

默认配置了常见的 BLE 串口服务 UUID：
- `0000FFE0` - 通用 BLE 串口服务
- `6E400001` - Nordic UART Service

如果你的设备使用其他 UUID，请修改 `bleManager.js` 中的配置：

```javascript
this.targetServiceUUIDs = ['你的服务UUID'];
this.targetWriteCharUUIDs = ['你的写特征值UUID'];
this.targetNotifyCharUUIDs = ['你的通知特征值UUID'];
```

### 2. 本机设备 ID

默认本机 ID 为 `VID=1, PID=0x001C, CHID=1`，可以在初始化时修改：

```javascript
bleManager.initCFDLink({
  vid: 0x0001,
  pid: 0x001C,
  chid: 1
});
```

### 3. MTU 设置

默认会尝试设置 MTU 为 512，如果失败则使用默认值 20。数据会自动分包发送。

### 4. 心跳机制

连接成功后会自动启动心跳，间隔 1 秒。可以通过以下方式控制：

```javascript
// 停止心跳
bleManager.stopHeartbeat();

// 启动心跳
bleManager.startHeartbeat();
```

### 5. 权限配置

`manifest.json` 已配置微信小程序蓝牙权限，包括：
- `scope.bluetooth` - 蓝牙权限
- `startBluetoothDevicesDiscovery` - 设备扫描
- `createBLEConnection` - BLE 连接
- 等等...

## 协议转换说明

### C 到 JavaScript 的主要转换

| C 类型 | JavaScript 类型 |
|--------|-----------------|
| `uint8_t` | `Uint8Array[n]` |
| `uint16_t` | `DataView.getUint16()` |
| `uint32_t` | `DataView.getUint32()` |
| `struct` | `class` 或 `Object` |
| `回调函数` | `callback` 或 `Promise` |

### 内存管理

C 代码中的 `cfdl_ema_malloc/free` 在 JavaScript 中由垃圾回收自动处理，无需手动管理。

### 字节序

CFDLink 协议使用**小端序 (Little-Endian)**，JavaScript 的 `DataView` 方法需要传入 `true` 作为第二个参数。

## 调试技巧

1. **查看原始数据**: 在日志区域可以看到发送和接收的原始 Hex 数据
2. **自定义发送**: 使用"自定义消息"功能可以发送任意 Hex 数据包
3. **设备列表**: CFDLink 设备列表会显示通过心跳发现的设备

## 常见问题

**Q: 扫描不到设备？**
- 确保手机蓝牙已开启
- 确保设备在广播状态
- 尝试靠近设备

**Q: 连接失败？**
- 检查设备是否已被其他设备连接
- 尝试重启设备和蓝牙

**Q: 收不到数据？**
- 检查通知特征值是否正确启用
- 检查设备是否正常响应

**Q: 发送失败？**
- 检查写特征值是否正确
- 检查数据长度是否超过 MTU

## License

MIT
