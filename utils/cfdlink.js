/**
 * CFDLink 协议完整 JavaScript 实现
 * 用于 UniApp 微信小程序蓝牙通信
 * @Author: Converted from C (cfdl_*.c/h)
 * @Description: CFDLink 蓝牙通信协议 - 完整实现
 */

// ==================== 协议常量定义 ====================

// 协议版本信息
const CFDL_BASEVERSION = 1;
const CFDL_VERSION_M = 1;
const CFDL_VERSION_S = 10;
const CFDL_VERSION_SOF = 354;
const CFDL_MSG_LEN = 2068;  // 最大消息长度

// 帧类型
const FRAME_TYPE = {
  REQ: 0,   // 请求帧
  ACK: 1,   // 应答帧
  DAT: 2,   // 数据帧
  RESI: 3   // 残帧
};

// 标准应答码
const ACK_CODE = {
  SUCCESS: 0,           // 标记命令执行成功
  FAIL: 1,              // 标记命令执行失败
  HARDWARE_ERROR: 2,    // 硬件忙或者硬件未就绪
  NO_COMMAND: 3,        // 命令本模块不支持
  ARG_ERROR: 4,         // 命令参数解析错误或参数越界
  SYSTEM_ERROR: 5,      // 系统处于异常工作状态中
  NO_SD: 6,             // 当前系统无SD卡
  SD_FULL: 7,           // 当前系统SD卡满了
  SD_INCOMPATIBLE: 8,   // 当前系统SD卡不兼容
  SD_WRITE: 9,          // 当前系统SD卡写错误
  SD_READ: 10,          // 当前系统SD卡读错误
  SD_OP_FILE: 11,       // 当前系统SD卡操作失败
  SD_FORMAT: 12,        // 当前系统SD卡格式化失败
  SD_FILESYSTEM: 13,    // 当前系统SD卡文件系统错误
  SD_FRAME: 14,         // 当前系统SD卡簇大小错误
  FILE_CUT_BIG: 15,     // 文件切片太大
  FILE_OPEN: 16,        // 无法打开文件
  FILE_REOPEN: 17,      // 主机文件系统占线
  FILE_DATA: 18,        // 文件未打开
  FILE_READ: 19,        // 文件读取失败
  TIME_OUT: 20,         // 操作超时
  SN_RWRITE: 21         // SN重复写入
};

// 消息ID定义 (来自各模块)
const MSG_ID = {
  // 基础消息
  HEARTBEAT: 0x0000,        // 心跳包
  NAME: 0x0001,             // 设备名 (cfdl_name)
  ATTRIBUTE_INFO: 0x0002,   // 属性信息 (cfdl_attribute)
  ATTRIBUTE_GET: 0x0003,    // 获取属性 (cfdl_attribute)
  ATTRIBUTE_SET: 0x0004,    // 设置属性值 (cfdl_attribute)
  ATTRIBUTE_VALUE: 0x0005,  // 获取属性值 (cfdl_attribute)
  ATTRIBUTE_PATH: 0x0006,   // 获取路径 (cfdl_attribute)
  ATTRIBUTE_SUB: 0x0007,    // 订阅 (cfdl_attribute)
  
  // 文件传输 (cfdl_file)
  FILE_BOOTLOAD: 0x0008,    // 进入Bootloader
  FILE_REQUEST: 0x0009,     // 请求文件
  FILE_DATA: 0x000B,        // 文件数据包
  FILE_END: 0x000C,         // 结束传输
  
  // 登录模块 (cfdl_login)
  LOGIN_OFFLINE: 0x000D,    // 设备下线
  LOGIN_ONLINE: 0x000E,     // 设备上线
  
  // 推送文件
  FILE_PUSH: 0x000F,        // 推送文件
  
  // 版本信息 (cfdl_version)
  VERSION: 0x0010,          // 版本信息
  
  // 语言 (cfdl_attribute)
  LANGUAGE_LIST: 0x0011,    // 语言列表
  ANYTHING: 0x0012,         // 透传 (cfdl_anything)
  LANGUAGE_ENTRY: 0x0013,   // 语言条目
  
  // 设备信息 (cfdl_info)
  INFO: 0x0015,             // 设备信息
  
  // 按键 (cfdl_key)
  KEY: 0x0016,              // 按键
  
  // SN (cfdl_sn)
  SN: 0x0017,               // 序列号
  
  // 别名 (cfdl_alias)
  ALIAS: 0x0018,            // 设备别名
  
  // 文件列表
  FILE_LIST: 0x0019,        // 文件列表
  
  // 时间 (cfdl_time)
  TIME: 0x001A,             // 时间同步
  
  // 简洁属性 (cfdl_sattribute)
  SATTRIBUTE_SET: 0x001E,   // 单个设置
  SATTRIBUTE_GET: 0x001F,   // 单个读取
  SATTRIBUTE_SET_ALL: 0x0020, // 批量设置
  SATTRIBUTE_GET_ALL: 0x0021, // 批量读取
  SATTRIBUTE_SUBSCRIBE: 0x0022, // 订阅
  
  // 批量文件
  FILE_BATCH: 0x0023,       // 批量文件数据
  
  // 私有协议 - 文件传输
  PRIVATE_FILE_TRANSFER: 0x8007,  // 私有文件传输协议
  
  // 私有协议 - 音频流
  PRIVATE_AUDIO_STREAM: 0x8008    // 私有音频流协议
};

// ==================== 数据类型转换工具 ====================

/**
 * 数据类型转换工具类 (对应 cfdl_ema.c 中的转换函数)
 */
class CFTypeConverter {
  static INT8(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getInt8(offset);
  }
  
  static UINT8(buffer, offset = 0) {
    const arr = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    return arr[offset];
  }
  
  static INT16(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getInt16(offset, true); // little-endian
  }
  
  static UINT16(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getUint16(offset, true);
  }
  
  static INT32(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getInt32(offset, true);
  }
  
  static UINT32(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getUint32(offset, true);
  }
  
  static FLOAT(buffer, offset = 0) {
    const view = new DataView(buffer.buffer || buffer);
    return view.getFloat32(offset, true);
  }
  
  static writeUint16(buffer, offset, value) {
    const view = new DataView(buffer.buffer || buffer);
    view.setUint16(offset, value, true);
  }
  
  static writeUint32(buffer, offset, value) {
    const view = new DataView(buffer.buffer || buffer);
    view.setUint32(offset, value, true);
  }
  
  static writeInt32(buffer, offset, value) {
    const view = new DataView(buffer.buffer || buffer);
    view.setInt32(offset, value, true);
  }
}

// ==================== 路由表节点 ====================

/**
 * 路由表节点 (对应 ro_node_t)
 */
class RouteNode {
  constructor() {
    this.en = 0;              // 使能
    this.heartbeat = 0;       // 心跳计数
    this.port = 0;            // 端口号
    this.id = { chid: 0, vid: 0, pid: 0 };  // 绑定的ID
    this.state = 0;           // 设备当前状态
    this.ability = 0;         // 信道能力
    this.qps = 0;             // 信道吞吐量
    this.runTime = 0;         // 当前运行时间
    this.mVersion = 0;        // 主版本
    this.sVersion = 0;        // 小版本
    this.deep = 0;            // 信道深度
    this.lastSeen = 0;        // 最后一次心跳时间
  }
}

// ==================== 简洁属性模块 ====================

/**
 * 简洁属性模块 (对应 cfdl_sattribute.c)
 */
class SAttributeModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.subscribers = [];
    this.onData = null;
  }
  
  /**
   * 设置单个属性
   */
  set(targetId, attId, data) {
    const payload = new Uint8Array(2 + data.length);
    payload[0] = attId & 0xFF;
    payload[1] = data.length;
    payload.set(data, 2);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SATTRIBUTE_SET,
      payload: payload
    });
  }
  
  /**
   * 获取单个属性
   */
  get(targetId, attId) {
    const payload = new Uint8Array(1);
    payload[0] = attId & 0xFF;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SATTRIBUTE_GET,
      payload: payload
    });
  }
  
  /**
   * 批量设置属性
   * @param data - 格式: ID[8bit]+LEN[8bit]+Value[NBit]...
   */
  setAll(targetId, data) {
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SATTRIBUTE_SET_ALL,
      payload: data
    });
  }
  
  /**
   * 批量读取属性
   * @param ids - 属性ID数组, 空数组表示全读取
   */
  getAll(targetId, ids = []) {
    const payload = new Uint8Array(1 + ids.length);
    payload[0] = ids.length;
    for (let i = 0; i < ids.length; i++) {
      payload[1 + i] = ids[i] & 0xFF;
    }
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SATTRIBUTE_GET_ALL,
      payload: payload
    });
  }
  
  /**
   * 订阅属性变化
   * @param type - 0: 全订阅, 0xFF: 取消订阅
   */
  subscribe(targetId, type = 0) {
    const payload = new Uint8Array(1);
    payload[0] = type; // 订阅类型: 0=全订阅, 0xFF=取消订阅
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SATTRIBUTE_SUBSCRIBE,
      payload: payload
    });
  }
  
  /**
   * 取消订阅属性变化
   */
  unsubscribe(targetId) {
    return this.subscribe(targetId, 0xFF);
  }
  
  /**
   * 处理接收到的消息
   */
  handleMessage(msg) {
    const result = {
      ack: ACK_CODE.SUCCESS,
      attId: 0,
      data: null
    };
    
    if (msg.msid === MSG_ID.SATTRIBUTE_SET) {
      if (msg.type === FRAME_TYPE.ACK) {
        result.ack = msg.payload[0];
        result.attId = msg.payload[1];
      }
    } else if (msg.msid === MSG_ID.SATTRIBUTE_GET) {
      if (msg.type === FRAME_TYPE.ACK) {
        result.ack = msg.payload[0];
        result.attId = msg.payload[1];
        if (result.ack === ACK_CODE.SUCCESS && msg.payload[2] > 0) {
          result.data = msg.payload.slice(3, 3 + msg.payload[2]);
        }
      }
    } else if (msg.msid === MSG_ID.SATTRIBUTE_GET_ALL) {
      if (msg.type === FRAME_TYPE.ACK) {
        result.ack = msg.payload[0];
        result.attributes = [];
        if (result.ack === ACK_CODE.SUCCESS) {
          let i = 1;
          while (i < msg.len) {
            const id = msg.payload[i];
            const len = msg.payload[i + 1];
            const data = msg.payload.slice(i + 2, i + 2 + len);
            result.attributes.push({ id, data });
            i += 2 + len;
          }
        }
      }
    } else if (msg.msid === MSG_ID.SATTRIBUTE_SUBSCRIBE) {
      if (msg.type === FRAME_TYPE.DAT) {
        // 订阅数据推送
        result.attId = msg.payload[0];
        const len = msg.payload[1];
        result.data = msg.payload.slice(2, 2 + len);
      }
    }
    
    return result;
  }
}

// ==================== 属性模块 ====================

/**
 * 属性模块 (对应 cfdl_attribute.c)
 */
class AttributeModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onData = null;
  }
  
  /**
   * 获取属性信息
   */
  getInfo(targetId, type = 0) {
    const payload = new Uint8Array(1);
    payload[0] = type;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_INFO,
      payload: payload
    });
  }
  
  /**
   * 获取属性项
   * @param path - 路径数组 [p1, p2, p3, p4]
   */
  getItem(targetId, path) {
    const payload = new Uint8Array(4);
    for (let i = 0; i < 4; i++) {
      payload[i] = path[i] || 0;
    }
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_GET,
      payload: payload
    });
  }
  
  /**
   * 设置属性值
   */
  setValue(targetId, path, valueStr) {
    const valueBytes = this.stringToBytes(valueStr);
    const payload = new Uint8Array(4 + valueBytes.length);
    for (let i = 0; i < 4; i++) {
      payload[i] = path[i] || 0;
    }
    payload.set(valueBytes, 4);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_SET,
      payload: payload
    });
  }
  
  /**
   * 获取属性值
   */
  getValue(targetId, path) {
    const payload = new Uint8Array(4);
    for (let i = 0; i < 4; i++) {
      payload[i] = path[i] || 0;
    }
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_VALUE,
      payload: payload
    });
  }
  
  /**
   * 通过名称获取路径
   */
  getPathFromName(targetId, name) {
    const nameBytes = this.stringToBytes(name);
    const payload = new Uint8Array(1 + nameBytes.length + 1);
    payload[0] = 0; // 通过name获取路径
    payload.set(nameBytes, 1);
    payload[1 + nameBytes.length] = 0;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_PATH,
      payload: payload
    });
  }
  
  /**
   * 获取语言列表
   */
  getLanguageList(targetId) {
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.LANGUAGE_LIST,
      payload: null
    });
  }
  
  /**
   * 获取语言条目
   */
  getLanguageEntry(targetId, lan) {
    const payload = new Uint8Array(2);
    payload[0] = lan.charCodeAt(0);
    payload[1] = lan.charCodeAt(1);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.LANGUAGE_ENTRY,
      payload: payload
    });
  }
  
  /**
   * 订阅属性
   */
  subscribe(targetId, path, type, arg1 = 0, arg2 = 0) {
    const payload = new Uint8Array(9);
    for (let i = 0; i < 4; i++) {
      payload[i] = path[i] || 0;
    }
    payload[4] = type;
    CFTypeConverter.writeUint16(payload, 5, arg1);
    CFTypeConverter.writeUint16(payload, 7, arg2);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ATTRIBUTE_SUB,
      payload: payload
    });
  }
  
  stringToBytes(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      bytes.push(str.charCodeAt(i));
    }
    return new Uint8Array(bytes);
  }
  
  bytesToString(bytes) {
    let str = '';
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) break;
      str += String.fromCharCode(bytes[i]);
    }
    return str;
  }
}

// ==================== 透传模块 ====================

/**
 * 透传模块 (对应 cfdl_anything.c)
 */
class AnythingModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onData = null;
  }
  
  /**
   * 发送透传数据
   */
  send(targetId, data) {
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.DAT,
      dst: targetId,
      msid: MSG_ID.ANYTHING,
      payload: data
    });
  }
  
  /**
   * 发送字符串(printf风格)
   */
  sendString(targetId, str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i);
    }
    return this.send(targetId, bytes);
  }
}

// ==================== 文件传输模块 ====================

/**
 * 文件传输模块 (对应 cfdl_file.c)
 */
class FileModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.task = null;
    this.onProgress = null;
    this.onComplete = null;
    this.onError = null;
  }
  
  /**
   * 请求进入Bootloader模式
   */
  bootload(targetId) {
    const payload = new Uint8Array(1);
    payload[0] = 2;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_BOOTLOAD,
      payload: payload
    });
  }
  
  /**
   * 请求文件
   */
  requestFile(targetId, type, fileName, sliceSize = 200) {
    const nameBytes = this.stringToBytes(fileName);
    const payload = new Uint8Array(3 + nameBytes.length + 1);
    payload[0] = type;
    CFTypeConverter.writeUint16(payload, 1, sliceSize);
    payload.set(nameBytes, 3);
    payload[3 + nameBytes.length] = 0;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_REQUEST,
      payload: payload
    });
  }
  
  /**
   * 请求数据包
   */
  requestData(targetId, index) {
    const payload = new Uint8Array(4);
    CFTypeConverter.writeUint32(payload, 0, index);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_DATA,
      payload: payload
    });
  }
  
  /**
   * 结束传输
   */
  endTransfer(targetId, ack, checksum = 0) {
    const payload = new Uint8Array(5);
    payload[0] = ack;
    CFTypeConverter.writeUint32(payload, 1, checksum);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_END,
      payload: payload
    });
  }
  
  /**
   * 推送文件请求
   */
  pushFile(targetId, type, localFile, remoteFile = '') {
    const localBytes = this.stringToBytes(localFile);
    const remoteBytes = this.stringToBytes(remoteFile);
    const payload = new Uint8Array(1 + localBytes.length + 1 + remoteBytes.length + 1);
    
    payload[0] = type;
    payload.set(localBytes, 1);
    payload[1 + localBytes.length] = 0;
    if (remoteBytes.length > 0) {
      payload.set(remoteBytes, 2 + localBytes.length);
      payload[2 + localBytes.length + remoteBytes.length] = 0;
    }
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_PUSH,
      payload: payload
    });
  }
  
  /**
   * 获取文件列表
   */
  getFileList(targetId, dir, type = 0) {
    const dirBytes = this.stringToBytes(dir);
    const payload = new Uint8Array(1 + dirBytes.length + 1);
    payload[0] = type;
    payload.set(dirBytes, 1);
    payload[1 + dirBytes.length] = 0;
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.FILE_LIST,
      payload: payload
    });
  }
  
  stringToBytes(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      bytes.push(str.charCodeAt(i));
    }
    return new Uint8Array(bytes);
  }
}

// ==================== 按键模块 ====================

/**
 * 按键模块 (对应 cfdl_key.c)
 */
class KeyModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onKey = null;
  }
  
  /**
   * 发送按键
   */
  send(targetId, keyData) {
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.KEY,
      payload: keyData
    });
  }
}

// ==================== 时间同步模块 ====================

/**
 * 时间同步模块 (对应 cfdl_time.c)
 */
class TimeModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.t1 = 0;
  }
  
  /**
   * 同步时间
   */
  sync(targetId, type = 0) {
    const payload = new Uint8Array(10);
    const now = Date.now();
    
    if (type === 0) {
      this.t1 = now;
    }
    
    payload[0] = type;
    payload[1] = 8; // 时区 UTC+8
    
    // T23 = Time * 2
    const t23 = BigInt(now) * 2n;
    const view = new DataView(payload.buffer);
    view.setBigInt64(2, t23, true);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.TIME,
      payload: payload
    });
  }
}

// ==================== 别名模块 ====================

/**
 * 别名模块 (对应 cfdl_alias.c)
 */
class AliasModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onData = null;
  }
  
  /**
   * 获取设备别名
   */
  get(targetId) {
    const payload = new Uint8Array(1);
    payload[0] = 0; // 读取模式
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ALIAS,
      payload: payload
    });
  }
  
  /**
   * 设置设备别名
   */
  set(targetId, alias) {
    const aliasBytes = this.stringToBytes(alias);
    const payload = new Uint8Array(1 + aliasBytes.length);
    payload[0] = 1; // 写入模式
    payload.set(aliasBytes, 1);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.ALIAS,
      payload: payload
    });
  }
  
  stringToBytes(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      bytes.push(str.charCodeAt(i));
    }
    return new Uint8Array(bytes);
  }
}

// ==================== 设备信息模块 ====================

/**
 * 设备信息模块 (对应 cfdl_info.c)
 */
class InfoModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onData = null;
  }
  
  /**
   * 获取设备信息
   */
  get(targetId) {
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.INFO,
      payload: null
    });
  }
  
  /**
   * 解析设备信息响应
   */
  parseResponse(payload) {
    if (!payload || payload.length < 2) return null;
    
    const result = {
      ack: payload[0],
      count: payload[1],
      items: []
    };
    
    if (result.ack === ACK_CODE.SUCCESS) {
      // 每个info节点: id(4字节) + value(1字节)
      const itemSize = 5;
      for (let i = 0; i < result.count && (2 + i * itemSize + itemSize) <= payload.length; i++) {
        const offset = 2 + i * itemSize;
        const id = CFTypeConverter.UINT32(payload, offset);
        const value = payload[offset + 4];
        result.items.push({ id, value });
      }
    }
    
    return result;
  }
}

// ==================== 登录模块 ====================

/**
 * 登录模块 (对应 cfdl_login.c)
 */
class LoginModule {
  constructor(cfdlink) {
    this.cfdlink = cfdlink;
    this.onLogin = null;
    this.onLogout = null;
  }
  
  /**
   * 通知设备上线
   */
  notifyOnline(targetId, selfId) {
    const payload = new Uint8Array(4);
    payload[0] = selfId.chid;
    payload[1] = selfId.vid;
    CFTypeConverter.writeUint16(payload, 2, selfId.pid);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.LOGIN_ONLINE,
      payload: payload
    });
  }
  
  /**
   * 通知设备下线
   */
  notifyOffline(targetId, deviceId) {
    const payload = new Uint8Array(4);
    payload[0] = deviceId.chid;
    payload[1] = deviceId.vid;
    CFTypeConverter.writeUint16(payload, 2, deviceId.pid);
    
    return this.cfdlink.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.LOGIN_OFFLINE,
      payload: payload
    });
  }
}

// ==================== 主协议类 ====================

/**
 * CFDLink 协议主类
 */
class CFDLink {
  constructor(options = {}) {
    // 本机设备ID
    this.selfId = {
      chid: options.chid || 1,
      vid: options.vid || 0x0001,
      pid: options.pid || 0x001C
    };
    
    // 发送序列号
    this.sendSeq = 0;
    
    // 接收状态机
    this.readState = 0;
    this.readBuffer = new Uint8Array(CFDL_MSG_LEN + 20);
    this.readIndex = 0;
    this.checkSum = 0;
    this.payloadLen = 0;
    this.payloadIndex = 0;
    
    // 回调函数
    this.onMessage = options.onMessage || null;
    this.onError = options.onError || null;
    this.onHeartbeat = options.onHeartbeat || null;
    this.onDeviceLogin = options.onDeviceLogin || null;
    this.onDeviceLogout = options.onDeviceLogout || null;
    this.sendCallback = options.sendCallback || null;  // 发送数据的回调
    
    // 路由表
    this.routeTable = new Map();
    
    // 应答等待表
    this.ackWaitList = new Map();
    
    // 消息处理器
    this.messageHandlers = new Map();
    
    // 时钟
    this.clock = 0;
    this.clockTimer = null;
    
    // 心跳
    this.heartbeatTimer = null;
    this.heartbeatInterval = 1000;
    
    // 子模块
    this.sattribute = new SAttributeModule(this);
    this.attribute = new AttributeModule(this);
    this.anything = new AnythingModule(this);
    this.file = new FileModule(this);
    this.key = new KeyModule(this);
    this.time = new TimeModule(this);
    this.alias = new AliasModule(this);
    this.info = new InfoModule(this);
    this.login = new LoginModule(this);
    
    // 残帧缓存
    this.residualFrames = new Map();
  }
  
  /**
   * 初始化
   */
  init() {
    this.readState = 0;
    this.readIndex = 0;
    this.checkSum = 0;
    this.sendSeq = 0;
    this.routeTable.clear();
    this.ackWaitList.clear();
    this.residualFrames.clear();
    this.startClock();
    
    // 注册 LOGIN 消息处理器
    this.registerHandler(MSG_ID.LOGIN_ONLINE, (msg) => this.handleLoginOnline(msg));
    this.registerHandler(MSG_ID.LOGIN_OFFLINE, (msg) => this.handleLoginOffline(msg));
  }
  
  /**
   * 启动时钟
   */
  startClock() {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
    }
    // 每1ms增加时钟计数
    this.clockTimer = setInterval(() => {
      this.clock++;
    }, 1);
    
    // 每50ms检查一次设备超时（与C代码保持一致）
    if (this.deviceCheckTimer) {
      clearInterval(this.deviceCheckTimer);
    }
    this.deviceCheckTimer = setInterval(() => {
      this.checkDeviceTimeout();
    }, 50);
    
    // 每100ms检查一次ACK超时
    if (this.ackCheckTimer) {
      clearInterval(this.ackCheckTimer);
    }
    this.ackCheckTimer = setInterval(() => {
      this.checkAckTimeout();
    }, 100);
  }
  
  /**
   * 停止时钟
   */
  stopClock() {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.deviceCheckTimer) {
      clearInterval(this.deviceCheckTimer);
      this.deviceCheckTimer = null;
    }
    if (this.ackCheckTimer) {
      clearInterval(this.ackCheckTimer);
      this.ackCheckTimer = null;
    }
  }
  
  /**
   * 启动心跳
   */
  startHeartbeat(sendCallback) {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      const data = this.buildHeartbeat();
      if (sendCallback) {
        sendCallback(data);
      }
    }, this.heartbeatInterval);
  }
  
  /**
   * 停止心跳
   */
  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
  
  /**
   * 构建心跳包 (13字节 payload)
   */
  buildHeartbeat(targetId = null) {
    const heartbeat = new Uint8Array(13);  // 修正为13字节
    const view = new DataView(heartbeat.buffer);
    
    heartbeat[0] = 0;                           // State (1字节)
    view.setUint16(1, CFDL_MSG_LEN, true);      // Ability (2字节)
    heartbeat[3] = 0;                           // Deep (1字节)
    heartbeat[4] = CFDL_VERSION_M;              // MVersion (1字节)
    heartbeat[5] = CFDL_VERSION_S;              // SVersion (1字节)
    view.setUint32(6, this.clock, true);        // RunTime (4字节)
    view.setUint16(10, 0, true);                // QPS (2字节)
    heartbeat[12] = 0x24;                       // HBTime (1字节)
    // 总计: 1+2+1+1+1+4+2+1 = 13字节
    
    return this.buildMessage({
      type: targetId ? FRAME_TYPE.ACK : FRAME_TYPE.DAT,
      dst: targetId || { chid: 0, vid: 0, pid: 0 },
      msid: MSG_ID.HEARTBEAT,
      payload: heartbeat
    });
  }
  
  /**
   * 构建消息帧
   */
  buildMessage(msg) {
    const payloadLen = msg.payload ? msg.payload.length : 0;
    const totalLen = 17 + payloadLen;
    const buffer = new ArrayBuffer(totalLen);
    const data = new Uint8Array(buffer);
    const view = new DataView(buffer);
    
    let index = 0;
    
    // 帧头
    data[index++] = 0x55;
    
    // 帧类型
    data[index++] = (CFDL_BASEVERSION << 4) | (msg.type & 0x0F);
    
    // 长度
    view.setUint16(index, payloadLen, true);
    index += 2;
    
    // SEQ
    if (msg.seq === undefined) {
      this.sendSeq++;
      msg.seq = this.sendSeq;
    }
    view.setUint16(index, msg.seq, true);
    index += 2;
    
    // 源ID
    data[index++] = this.selfId.chid;
    data[index++] = this.selfId.vid;
    view.setUint16(index, this.selfId.pid, true);
    index += 2;
    
    // 目标ID
    const dst = msg.dst || { chid: 0, vid: 0, pid: 0 };
    data[index++] = dst.chid || 0;
    data[index++] = dst.vid || 0;
    view.setUint16(index, dst.pid || 0, true);
    index += 2;
    
    // 消息ID
    view.setUint16(index, msg.msid || 0, true);
    index += 2;
    
    // Payload
    if (msg.payload && payloadLen > 0) {
      for (let i = 0; i < payloadLen; i++) {
        data[index++] = msg.payload[i];
      }
    }
    
    // 校验和
    let checksum = 0;
    for (let i = 0; i < index; i++) {
      checksum += data[i];
    }
    data[index] = checksum & 0xFF;
    
    return buffer;
  }
  
  /**
   * 解析接收数据
   */
  parseData(data) {
    const bytes = new Uint8Array(data);
    const now = Date.now();
    
    // 超时检测：如果上次接收数据超过 500ms，且状态机不在初始状态，则重置
    // 这用于处理 BLE 分片传输中丢包导致的状态机卡死问题
    if (this.readState !== 0 && this.lastReceiveTime) {
      const elapsed = now - this.lastReceiveTime;
      if (elapsed > 500) {
        console.log('[CFDLink] 接收超时 (' + elapsed + 'ms)，重置状态机，已收到', this.payloadIndex, '/', this.payloadLen, '字节');
        this.readState = 0;
        this.checkSum = 0;
      }
    }
    this.lastReceiveTime = now;
    
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      this.checkSum += c;
      
      switch (this.readState) {
        case 0:
          if (c === 0x55) {
            this.readBuffer[0] = c;
            this.checkSum = c;
            this.readState = 1;
            this.readIndex = 1;
          }
          break;
          
        case 1:
          if ((c >> 4) !== CFDL_BASEVERSION) {
            this.readState = 0;
            break;
          }
          this.readBuffer[this.readIndex++] = c;
          this.readState = 2;
          break;
          
        case 2: case 3: case 4: case 5: case 6: case 7:
        case 8: case 9: case 10: case 11: case 12: case 13: case 14:
          this.readBuffer[this.readIndex++] = c;
          this.readState++;
          break;
          
        case 15:
          this.readBuffer[this.readIndex++] = c;
          this.payloadLen = this.readBuffer[2] | (this.readBuffer[3] << 8);
          this.payloadIndex = 0;
          
          if (this.payloadLen > CFDL_MSG_LEN) {
            if (this.onError) this.onError('RLEN_ERROR', '消息过长');
            this.readState = 0;
            break;
          }
          
          this.readState = this.payloadLen === 0 ? 17 : 16;
          break;
          
        case 16:
          this.readBuffer[this.readIndex++] = c;
          this.payloadIndex++;
          if (this.payloadIndex >= this.payloadLen) {
            this.readState = 17;
          }
          break;
          
        case 17:
          const expectedCheck = (this.checkSum - c) & 0xFF;
          if (c === expectedCheck) {
            this.processMessage();
          } else {
            // 校验错误，打印详细信息
            const msid = this.readBuffer[14] | (this.readBuffer[15] << 8);
            const frameLen = this.readBuffer[2] | (this.readBuffer[3] << 8);
            console.warn('[CFDLink] 校验错误! MSID=0x' + msid.toString(16).padStart(4, '0') + 
                         ', 帧长=' + frameLen + 
                         ', 期望校验=' + expectedCheck.toString(16) + 
                         ', 实际=' + c.toString(16));
            if (this.onError) this.onError('CHECK_ERROR', '校验错误');
          }
          this.readState = 0;
          this.checkSum = 0;
          break;
          
        default:
          this.readState = 0;
          this.checkSum = 0;
          break;
      }
    }
  }
  
  /**
   * 处理消息
   */
  processMessage() {
    const view = new DataView(this.readBuffer.buffer);
    
    const msg = {
      type: this.readBuffer[1] & 0x0F,
      len: view.getUint16(2, true),
      seq: view.getUint16(4, true),
      src: {
        chid: this.readBuffer[6],
        vid: this.readBuffer[7],
        pid: view.getUint16(8, true)
      },
      dst: {
        chid: this.readBuffer[10],
        vid: this.readBuffer[11],
        pid: view.getUint16(12, true)
      },
      msid: view.getUint16(14, true),
      payload: null
    };
    
    if (msg.len > 0) {
      msg.payload = new Uint8Array(msg.len);
      for (let i = 0; i < msg.len; i++) {
        msg.payload[i] = this.readBuffer[16 + i];
      }
    }
    
    // 残帧处理
    if (msg.type === FRAME_TYPE.RESI) {
      this.handleResidualFrame(msg);
      return;
    }
    
    // 检查是否有残帧需要拼接
    const srcKey = `${msg.src.vid}-${msg.src.pid}-${msg.src.chid}`;
    if (this.residualFrames.has(srcKey)) {
      const residual = this.residualFrames.get(srcKey);
      if (residual.msid === msg.msid) {
        // 拼接残帧
        const combined = new Uint8Array(residual.data.length + msg.len);
        combined.set(residual.data);
        combined.set(msg.payload, residual.data.length);
        msg.payload = combined;
        msg.len = combined.length;
        this.residualFrames.delete(srcKey);
      }
    }
    
    // 心跳处理
    if (msg.msid === MSG_ID.HEARTBEAT) {
      this.handleHeartbeat(msg);
      return;
    }
    
    // ACK处理
    if (msg.type === FRAME_TYPE.ACK) {
      this.handleAck(msg);
    }
    
    // 回调
    if (this.onMessage) {
      this.onMessage(msg);
    }
    
    // 消息处理器
    const handler = this.messageHandlers.get(msg.msid);
    if (handler) {
      handler(msg);
    }
  }
  
  /**
   * 处理残帧
   */
  handleResidualFrame(msg) {
    const srcKey = `${msg.src.vid}-${msg.src.pid}-${msg.src.chid}`;
    
    if (this.residualFrames.has(srcKey)) {
      const residual = this.residualFrames.get(srcKey);
      if (residual.msid === msg.msid) {
        // 拼接
        const combined = new Uint8Array(residual.data.length + msg.len);
        combined.set(residual.data);
        combined.set(msg.payload, residual.data.length);
        residual.data = combined;
        residual.seqCheck += msg.seq;
      }
    } else {
      this.residualFrames.set(srcKey, {
        msid: msg.msid,
        data: msg.payload ? new Uint8Array(msg.payload) : new Uint8Array(0),
        seqCheck: msg.seq
      });
    }
  }
  
  /**
   * 处理心跳
   */
  handleHeartbeat(msg) {
    if (!msg.payload || msg.payload.length < 13) return;
    
    const view = new DataView(msg.payload.buffer);
    const heartbeat = {
      state: msg.payload[0],
      ability: view.getUint16(1, true),
      deep: msg.payload[3],
      mVersion: msg.payload[4],
      sVersion: msg.payload[5],
      runTime: view.getUint32(6, true),
      qps: view.getUint16(10, true),
      hbTime: msg.payload[12]
    };
    
    const key = `${msg.src.vid}-${msg.src.pid}-${msg.src.chid}`;
    const isNew = !this.routeTable.has(key);
    
    // 更新路由表
    let node = this.routeTable.get(key);
    if (!node) {
      node = new RouteNode();
      this.routeTable.set(key, node);
    }
    
    node.en = 1;
    node.id = { ...msg.src };
    node.state = heartbeat.state;
    node.ability = heartbeat.ability;
    node.qps = heartbeat.qps;
    node.runTime = heartbeat.runTime;
    node.mVersion = heartbeat.mVersion;
    node.sVersion = heartbeat.sVersion;
    node.deep = heartbeat.deep;
    node.lastSeen = this.clock;
    node.heartbeat = this.parseHBTime(heartbeat.hbTime) * 3;
    
    if (this.onHeartbeat) {
      this.onHeartbeat(msg.src, heartbeat);
    }
    
    if (isNew && this.onDeviceLogin) {
      this.onDeviceLogin(msg.src, heartbeat);
    }
  }
  
  /**
   * 解析心跳时间 (CF_SNUMBER)
   * C宏定义: #define CF_SNUMBER(x) (x&0x0f)<<((x>>2)&0xFC)
   * 例如: 0x24 -> (4) << (8) = 1024ms
   */
  parseHBTime(hbTime) {
    // CF_SNUMBER: (x&0x0f)<<((x>>2)&0xFC)
    const coef = hbTime & 0x0F;           // 低4位：系数
    const shift = (hbTime >> 2) & 0xFC;   // 高位移位量（清除低2位）
    return coef << shift;
  }
  
  /**
   * 处理ACK
   */
  handleAck(msg) {
    const key = `${msg.msid}-${msg.seq}`;
    const waitItem = this.ackWaitList.get(key);
    
    if (waitItem) {
      clearTimeout(waitItem.timer);
      this.ackWaitList.delete(key);
      if (waitItem.resolve) {
        waitItem.resolve(msg);
      }
    }
  }
  
  /**
   * 检查ACK超时
   */
  checkAckTimeout() {
    const timeout = 1000;
    for (const [key, item] of this.ackWaitList) {
      if (this.clock - item.time > timeout) {
        this.ackWaitList.delete(key);
        if (item.reject) {
          item.reject(new Error('ACK超时'));
        }
      }
    }
  }
  
  /**
   * 检查设备超时
   */
  checkDeviceTimeout() {
    for (const [key, node] of this.routeTable) {
      if (node.en === 1) {
        node.heartbeat -= 50;
        if (node.heartbeat <= 0) {
          node.en = 0;
          if (this.onDeviceLogout) {
            this.onDeviceLogout(node.id);
          }
          this.routeTable.delete(key);
        }
      }
    }
  }
  
  /**
   * 注册消息处理器
   */
  registerHandler(msid, handler) {
    this.messageHandlers.set(msid, handler);
  }
  
  /**
   * 处理设备上线消息 (0x000E)
   * 设备发送此消息通知我们它上线了
   */
  handleLoginOnline(msg) {
    if (msg.type === FRAME_TYPE.REQ) {
      // 解析设备ID
      if (msg.payload && msg.payload.length >= 4) {
        const deviceId = {
          chid: msg.payload[0],
          vid: msg.payload[1],
          pid: CFTypeConverter.UINT16(msg.payload, 2)
        };
        
        // 回调通知
        if (this.onDeviceLogin) {
          this.onDeviceLogin(deviceId, null);
        }
      }
      
      // 发送ACK响应
      if (this.sendCallback) {
        const ackMsg = this.buildMessage({
          type: FRAME_TYPE.ACK,
          seq: msg.seq,
          dst: msg.src,
          msid: MSG_ID.LOGIN_ONLINE,
          payload: new Uint8Array([ACK_CODE.SUCCESS])
        });
        this.sendCallback(ackMsg);
      }
    }
  }
  
  /**
   * 处理设备下线消息 (0x000D)
   * 设备发送此消息通知我们某设备下线了
   */
  handleLoginOffline(msg) {
    if (msg.type === FRAME_TYPE.REQ) {
      // 解析设备ID
      if (msg.payload && msg.payload.length >= 4) {
        const deviceId = {
          chid: msg.payload[0],
          vid: msg.payload[1],
          pid: CFTypeConverter.UINT16(msg.payload, 2)
        };
        
        // 从路由表删除
        const key = `${deviceId.vid}-${deviceId.pid}-${deviceId.chid}`;
        if (this.routeTable.has(key)) {
          this.routeTable.delete(key);
        }
        
        // 回调通知
        if (this.onDeviceLogout) {
          this.onDeviceLogout(deviceId);
        }
      }
    }
  }
  
  /**
   * 获取设备列表
   */
  getDeviceList() {
    const devices = [];
    for (const [key, node] of this.routeTable) {
      if (node.en) {
        devices.push({
          key,
          id: node.id,
          state: node.state,
          ability: node.ability,
          qps: node.qps,
          runTime: node.runTime,
          mVersion: node.mVersion,
          sVersion: node.sVersion,
          deep: node.deep,
          lastSeen: node.lastSeen
        });
      }
    }
    return devices;
  }
  
  // ==================== 便捷方法 ====================
  
  /**
   * 获取设备名
   */
  getDeviceName(targetId) {
    return this.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.NAME,
      payload: null
    });
  }
  
  /**
   * 获取设备版本
   */
  getDeviceVersion(targetId) {
    return this.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.VERSION,
      payload: null
    });
  }
  
  /**
   * 获取设备SN
   */
  getDeviceSN(targetId, type = 0) {
    const payload = new Uint8Array(1);
    payload[0] = type;
    
    return this.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SN,
      payload: payload
    });
  }
  
  /**
   * 设置设备SN
   */
  setDeviceSN(targetId, sn) {
    const snBytes = new Uint8Array(sn.length + 1);
    snBytes[0] = 1; // 设置模式
    for (let i = 0; i < sn.length; i++) {
      snBytes[i + 1] = sn.charCodeAt(i);
    }
    
    return this.buildMessage({
      type: FRAME_TYPE.REQ,
      dst: targetId,
      msid: MSG_ID.SN,
      payload: snBytes
    });
  }
  
  /**
   * 获取设备别名
   */
  getDeviceAlias(targetId) {
    return this.alias.get(targetId);
  }
  
  /**
   * 设置设备别名
   */
  setDeviceAlias(targetId, alias) {
    return this.alias.set(targetId, alias);
  }
  
  /**
   * 获取设备信息
   */
  getDeviceInfo(targetId) {
    return this.info.get(targetId);
  }
  
  /**
   * 同步时间
   */
  syncTime(targetId) {
    return this.time.sync(targetId);
  }
  
  /**
   * 发送透传数据
   */
  sendAnything(targetId, data) {
    return this.anything.send(targetId, data);
  }
  
  /**
   * 发送ACK
   */
  sendAck(originalMsg, ackCode, data = null) {
    let payload;
    if (data) {
      payload = new Uint8Array(1 + data.length);
      payload[0] = ackCode;
      payload.set(data, 1);
    } else {
      payload = new Uint8Array([ackCode]);
    }
    
    return this.buildMessage({
      type: FRAME_TYPE.ACK,
      seq: originalMsg.seq,
      dst: originalMsg.src,
      msid: originalMsg.msid,
      payload: payload
    });
  }
  
  // ==================== 工具方法 ====================
  
  static bufferToHex(buffer) {
    const bytes = new Uint8Array(buffer);
    return Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join(' ');
  }
  
  static hexToBuffer(hex) {
    const cleanHex = hex.replace(/\s+/g, '');
    const bytes = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
    }
    return bytes.buffer;
  }
  
  static stringToBytes(str) {
    const bytes = new Uint8Array(str.length);	
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i);
    }
    return bytes;
  }
  
  static bytesToString(bytes) {
    let str = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === 0) break;
      str += String.fromCharCode(arr[i]);
    }
    return str;
  }
}

// 导出
export {
  CFDLink,
  FRAME_TYPE,
  ACK_CODE,
  MSG_ID,
  CFDL_MSG_LEN,
  CFDL_VERSION_M,
  CFDL_VERSION_S,
  CFTypeConverter,
  RouteNode,
  SAttributeModule,
  AttributeModule,
  AnythingModule,
  FileModule,
  KeyModule,
  TimeModule,
  AliasModule,
  InfoModule,
  LoginModule
};

export default CFDLink;
