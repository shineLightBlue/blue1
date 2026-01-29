/**
 * CFDLink BLE 文件传输协议模块
 * 私有协议 0x8007 实现
 * 用于录音文件等数据传输
 * 
 * MTU: 180 (实际可用数据约 177 字节)
 * 每包数据长度: 1045 字节 (Filedata_len)
 * 
 * 注意: 一个私有协议包(约1053字节)会被分成多个BLE包传输，需要缓冲区拼接
 */

// ==================== 协议常量定义 ====================

// 私有协议包头
const PRIVATE_HEADER = 0xAA;

// 私有协议命令 (0x8007 文件传输)
const PRIVATE_CMD = {
  GET_FILE_LIST: 0x80,       // 命令1: 获取文件列表
  REQUEST_FILE: 0x81,        // 命令2: 请求文件传输
  START_TRANSFER: 0x82,      // 命令3: 请求开始传输文件
  RESEND_DATA: 0x83,         // 命令4: 请求数据补发
  TRANSFER_COMPLETE: 0x84,   // 命令5: 设备发送文件传输完成
  FILE_RECEIVED: 0x85,       // 命令6: APP接收文件成功
  ERROR_REPORT: 0x90         // 命令7: 错误上报
};

// 音频流命令 (0x8008 私有协议)
const AUDIO_STREAM_CMD = {
  AUDIO_DATA: 0x70,          // 音频流数据
  AUDIO_STOP: 0x71           // 音频流停止
};

// 有效的命令码列表 (包含文件传输和音频流命令)
const VALID_CMDS = [0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x90, 0x70, 0x71];

// 错误码
const FILE_ERROR = {
  LIST_EMPTY: 1,             // 文件列表为空没有文件
  FILE_NOT_EXIST: 2,         // 请求文件不存在
  SEQ_ERROR: 3               // 请求文件序号错误
};

// 每包数据长度 (协议规定)
const FILE_DATA_LEN = 1045;

// 私有协议包最大长度 (头部8字节 + 数据10字节 + 文件数据1045字节)
const MAX_PRIVATE_PACKET_LEN = 8 + 10 + FILE_DATA_LEN;

// CRC32 查找表
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

/**
 * 计算 CRC32
 * @param {Uint8Array} data - 数据
 * @returns {number} CRC32值
 */
function calculateCRC32(data) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * 计算 MD5
 * @param {Uint8Array} data - 数据
 * @returns {string} MD5 哈希值 (32位十六进制字符串)
 */
function calculateMD5(data) {
  // MD5 常量
  const K = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee,
    0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be,
    0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa,
    0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
    0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c,
    0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
    0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039,
    0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1,
    0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
  ];
  
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  
  function leftRotate(x, c) {
    return ((x << c) | (x >>> (32 - c))) >>> 0;
  }
  
  // 预处理：添加填充
  const originalLength = data.length;
  const bitLength = originalLength * 8;
  
  // 计算填充后的长度（需要是64字节的倍数）
  let paddedLength = originalLength + 1;
  while (paddedLength % 64 !== 56) {
    paddedLength++;
  }
  paddedLength += 8; // 添加原始长度（8字节）
  
  const padded = new Uint8Array(paddedLength);
  padded.set(data);
  padded[originalLength] = 0x80; // 添加1位
  
  // 添加原始长度（小端序，64位）
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000), true);
  
  // 初始化哈希值
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  
  // 处理每个64字节块
  for (let i = 0; i < paddedLength; i += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(i + j * 4, true);
    }
    
    let A = a0, B = b0, C = c0, D = d0;
    
    for (let j = 0; j < 64; j++) {
      let F, g;
      
      if (j < 16) {
        F = (B & C) | ((~B) & D);
        g = j;
      } else if (j < 32) {
        F = (D & B) | ((~D) & C);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        F = B ^ C ^ D;
        g = (3 * j + 5) % 16;
      } else {
        F = C ^ (B | (~D));
        g = (7 * j) % 16;
      }
      
      F = (F + A + K[j] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + leftRotate(F, S[j])) >>> 0;
    }
    
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  
  // 输出为十六进制字符串（小端序）
  function toHex(n) {
    const bytes = [
      n & 0xff,
      (n >>> 8) & 0xff,
      (n >>> 16) & 0xff,
      (n >>> 24) & 0xff
    ];
    return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  
  return toHex(a0) + toHex(b0) + toHex(c0) + toHex(d0);
}

/**
 * 时间戳转文件名
 * @param {number} timestamp - Unix时间戳
 * @returns {string} 格式化的文件名
 */
function timestampToFileName(timestamp) {
  const date = new Date(timestamp * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  const second = String(date.getSeconds()).padStart(2, '0');
  return `${year}${month}${day}_${hour}${minute}${second}`;
}

/**
 * BLE 文件传输管理器
 */
class BLEFileTransfer {
  constructor(options = {}) {
    // MTU 配置 (默认180)
    this.mtu = options.mtu || 180;
    
    // 发送回调
    this.sendCallback = options.sendCallback || null;
    
    // 事件回调 - 文件传输
    this.onFileListReceived = options.onFileListReceived || null;
    this.onFileInfoReceived = options.onFileInfoReceived || null;
    this.onFileDataReceived = options.onFileDataReceived || null;
    this.onFileTransferComplete = options.onFileTransferComplete || null;
    this.onFileTransferProgress = options.onFileTransferProgress || null;
    this.onError = options.onError || null;
    
    // 事件回调 - 音频流
    this.onAudioStreamData = options.onAudioStreamData || null;
    this.onAudioStreamStart = options.onAudioStreamStart || null;
    this.onAudioStreamStop = options.onAudioStreamStop || null;
    
    // 当前传输状态
    this.currentTransfer = null;
    
    // 接收缓冲区 (用于拼接私有协议数据，因为一个私有协议包会被分成多个BLE包)
    this.receiveBuffer = new Uint8Array(0);
    
    // 文件数据缓存
    this.fileDataCache = new Map();
    
    // 丢包记录
    this.missingPackets = new Set();
    
    // 补发重试计数器 (必须是成员变量，避免每次调用 requestMissingPackets 时被重置)
    this.resendRetryCount = 0;
    this.maxResendRetries = 5;  // 总轮数
    
    // 单个包的重试计数器（跨轮次累计）
    this.packetRetryCount = new Map();  // seq -> 重试次数
    this.maxRetryPerPacketTotal = 15;   // 单个包最多重试15次就永久跳过
    this.skippedPackets = new Set();    // 永久跳过的包
    this.isResending = false;           // 补发请求互斥锁
    
    // 音频流状态
    this.audioStreamActive = false;
    this.audioStreamBuffer = [];
  }
  
  /**
   * 设置 MTU
   * @param {number} mtu - MTU值
   */
  setMTU(mtu) {
    this.mtu = mtu;
    console.log('[BLEFileTransfer] MTU set to:', mtu);
  }
  
  /**
   * 构建私有协议数据包
   * @param {number} cmd - 命令
   * @param {Uint8Array} data - 数据
   * @returns {Uint8Array} 完整数据包
   */
  buildPrivatePacket(cmd, data = new Uint8Array(0)) {
    const dataLen = data.length;
    const packet = new Uint8Array(8 + dataLen);
    const view = new DataView(packet.buffer);
    
    // 包头 (1 byte)
    packet[0] = PRIVATE_HEADER;
    
    // 计算 CRC32 (命令 + 长度 + data)
    const crcData = new Uint8Array(3 + dataLen);
    crcData[0] = cmd;
    crcData[1] = dataLen & 0xFF;
    crcData[2] = (dataLen >> 8) & 0xFF;
    crcData.set(data, 3);
    const crc = calculateCRC32(crcData);
    
    // 校验和 (4 bytes, little-endian)
    view.setUint32(1, crc, true);
    
    // 命令 (1 byte)
    packet[5] = cmd;
    
    // 长度 (2 bytes, little-endian)
    view.setUint16(6, dataLen, true);
    
    // 数据
    if (dataLen > 0) {
      packet.set(data, 8);
    }
    
    return packet;
  }
  
  /**
   * 解析私有协议数据包
   * @param {Uint8Array} packet - 数据包
   * @returns {Object|null} 解析结果
   */
  parsePrivatePacket(packet) {
    if (!packet || packet.length < 8) {
      return null;
    }
    
    // 检查包头
    if (packet[0] !== PRIVATE_HEADER) {
      return null;
    }
    
    const view = new DataView(packet.buffer, packet.byteOffset);
    
    // 解析字段
    const checksum = view.getUint32(1, true);
    const cmd = packet[5];
    const dataLen = view.getUint16(6, true);
    
    // 检查命令是否有效
    if (!VALID_CMDS.includes(cmd)) {
      return null;
    }
    
    // 检查数据长度是否合理
    if (dataLen > MAX_PRIVATE_PACKET_LEN) {
      return null;
    }
    
    // 检查数据长度
    if (packet.length < 8 + dataLen) {
      return null;
    }
    
    // 提取数据
    const data = packet.slice(8, 8 + dataLen);
    
    // 验证 CRC32 校验和
    // CRC 计算范围: cmd(1) + dataLen(2) + data(N)
    const crcData = packet.slice(5, 8 + dataLen);
    const calculatedChecksum = calculateCRC32(crcData);
    
    if (calculatedChecksum !== checksum) {
      console.error('[BLEFileTransfer] ⚠️ CRC32 校验失败! 丢弃此包');
      console.error('  期望 CRC:', checksum.toString(16));
      console.error('  计算 CRC:', calculatedChecksum.toString(16));
      console.error('  命令:', '0x' + cmd.toString(16), '数据长度:', dataLen);
      // CRC 校验失败，丢弃这个损坏的包
      return null;
    }
    
    return {
      cmd,
      dataLen,
      data,
      checksum,
      checksumValid: calculatedChecksum === checksum
    };
  }
  
  /**
   * 命令1: 获取文件列表
   * @param {number} maxCount - 最大文件数量 (默认20)
   * @returns {Uint8Array} 数据包
   */
  getFileList(maxCount = 20) {
    const data = new Uint8Array(1);
    data[0] = Math.min(maxCount, 20); // 最大20
    
    const packet = this.buildPrivatePacket(PRIVATE_CMD.GET_FILE_LIST, data);
    console.log('[BLEFileTransfer] 获取文件列表, maxCount:', maxCount);
    return packet;
  }
  
  /**
   * 命令2: 请求文件信息/传输
   * @param {number} fileTimestamp - 文件名时间戳 (4字节)
   * @returns {Uint8Array} 数据包
   */
  requestFileTransfer(fileTimestamp) {
    const data = new Uint8Array(4);
    const view = new DataView(data.buffer);
    view.setUint32(0, fileTimestamp, true);
    
    const packet = this.buildPrivatePacket(PRIVATE_CMD.REQUEST_FILE, data);
    console.log('[BLEFileTransfer] 请求文件信息, timestamp:', fileTimestamp, 
                '(', timestampToFileName(fileTimestamp), ')');
    return packet;
  }
  
  /**
   * 命令2: 请求文件信息 (requestFileTransfer 的别名，保持兼容性)
   * @param {number} fileTimestamp - 文件名时间戳 (4字节)
   * @returns {Uint8Array} 数据包
   */
  requestFileInfo(fileTimestamp) {
    return this.requestFileTransfer(fileTimestamp);
  }
  
  /**
   * 命令3: 请求开始传输文件
   * @param {number} fileTimestamp - 文件名时间戳 (4字节)
   * @param {number} startSeq - 起始序号 (4字节, 默认0)
   * @returns {Uint8Array} 数据包
   */
  startFileTransfer(fileTimestamp, startSeq = 0) {
    const data = new Uint8Array(8);
    const view = new DataView(data.buffer);
    view.setUint32(0, fileTimestamp, true);
    view.setUint32(4, startSeq, true);
    
    // 保留之前获取的文件信息（如果有的话）
    const previousFileSize = this.currentTransfer?.fileSize || 0;
    const previousTotalPackets = this.currentTransfer?.totalPackets || 0;
    const previousMd5 = this.currentTransfer?.md5 || '';
    
    // 初始化传输状态
    this.currentTransfer = {
      fileTimestamp,
      startSeq,
      receivedPackets: new Map(),
      totalPackets: previousTotalPackets,
      fileSize: previousFileSize,
      md5: previousMd5,
      startTime: Date.now()
    };
    
    // 清空丢包记录和缓冲区，重置重试计数器
    this.missingPackets.clear();
    this.receiveBuffer = new Uint8Array(0);
    this.resendRetryCount = 0;  // 重置补发重试计数器
    this.packetRetryCount.clear();  // 清除单包重试计数
    this.skippedPackets.clear();    // 清除永久跳过列表
    this.isResending = false;       // 清除互斥锁
    
    const packet = this.buildPrivatePacket(PRIVATE_CMD.START_TRANSFER, data);
    console.log('[BLEFileTransfer] 开始传输文件, timestamp:', fileTimestamp, 'startSeq:', startSeq,
                'fileSize:', previousFileSize, 'totalPackets:', previousTotalPackets);
    return packet;
  }
  
  /**
   * 命令4: 请求数据补发
   * @param {number} packetSeq - 需要补发的包序号
   * @returns {Uint8Array} 数据包
   */
  requestResend(packetSeq) {
    const data = new Uint8Array(4);
    const view = new DataView(data.buffer);
    view.setUint32(0, packetSeq, true);
    
    const packet = this.buildPrivatePacket(PRIVATE_CMD.RESEND_DATA, data);
    console.log('[BLEFileTransfer] 请求补发包:', packetSeq);
    return packet;
  }
  
  /**
   * 命令6: 确认文件接收成功
   * @param {number} fileTimestamp - 文件名时间戳
   * @returns {Uint8Array} 数据包
   */
  confirmFileReceived(fileTimestamp) {
    const data = new Uint8Array(4);
    const view = new DataView(data.buffer);
    view.setUint32(0, fileTimestamp, true);
    
    const packet = this.buildPrivatePacket(PRIVATE_CMD.FILE_RECEIVED, data);
    console.log('[BLEFileTransfer] 确认文件接收成功, timestamp:', fileTimestamp);
    return packet;
  }
  
  /**
   * 处理接收到的私有协议数据
   * 由于 BLE MTU 限制，一个私有协议包(约1053字节)会被分成多个BLE包传输
   * 需要使用缓冲区拼接
   * @param {Uint8Array} data - 接收到的数据
   */
  handleReceivedData(data) {
    // 检查是否是简单的 ACK 响应 (只有1字节)
    if (data.length === 1) {
      if (data[0] !== 0x00) {
        console.log('[BLEFileTransfer] 命令执行失败, ACK:', data[0]);
        if (this.onError) {
          this.onError({ code: data[0], message: `命令执行失败: ACK=${data[0]}` });
        }
      }
      return;
    }
    
    // 将数据追加到接收缓冲区
    this.appendToReceiveBuffer(data);
    
    // 尝试解析完整的数据包
    this.processReceiveBuffer();
  }
  
  /**
   * 追加数据到接收缓冲区
   * @param {Uint8Array} data - 数据
   */
  appendToReceiveBuffer(data) {
    const newBuffer = new Uint8Array(this.receiveBuffer.length + data.length);
    newBuffer.set(this.receiveBuffer, 0);
    newBuffer.set(data, this.receiveBuffer.length);
    this.receiveBuffer = newBuffer;
  }
  
  /**
   * Buffer转Hex字符串 (调试用)
   */
  bufferToHex(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ');
  }
  
  /**
   * 处理接收缓冲区，提取完整的私有协议包
   */
  processReceiveBuffer() {
    // 限制缓冲区大小，防止内存泄漏
    if (this.receiveBuffer.length > 100000) {
      console.warn('[BLEFileTransfer] 接收缓冲区过大，清空');
      this.receiveBuffer = new Uint8Array(0);
      return;
    }
    
    while (this.receiveBuffer.length >= 8) {
      // 查找有效的包头 (0xAA 且命令有效)
      let headerIndex = this.findValidHeader();
      
      if (headerIndex === -1) {
        // 没有找到有效包头，清空缓冲区
        this.receiveBuffer = new Uint8Array(0);
        return;
      }
      
      // 跳过包头之前的数据
      if (headerIndex > 0) {
        this.receiveBuffer = this.receiveBuffer.slice(headerIndex);
      }
      
      // 检查是否有足够的数据解析头部
      if (this.receiveBuffer.length < 8) {
        return; // 等待更多数据
      }
      
      // 解析数据长度
      const view = new DataView(this.receiveBuffer.buffer, this.receiveBuffer.byteOffset);
      const cmd = this.receiveBuffer[5];
      const dataLen = view.getUint16(6, true);
      const totalLen = 8 + dataLen;
      
      // 检查数据长度是否合理
      if (dataLen > MAX_PRIVATE_PACKET_LEN || !VALID_CMDS.includes(cmd)) {
        // 数据长度异常或命令无效，跳过这个字节继续查找
        this.receiveBuffer = this.receiveBuffer.slice(1);
        continue;
      }
      
      // 检查是否有完整的数据包
      if (this.receiveBuffer.length < totalLen) {
        return; // 等待更多数据
      }
      
      // 提取完整数据包
      const packet = this.receiveBuffer.slice(0, totalLen);
      this.receiveBuffer = this.receiveBuffer.slice(totalLen);
      
      // 解析并处理数据包
      const parsed = this.parsePrivatePacket(packet);
      if (parsed) {
        this.handlePrivatePacket(parsed);
      }
    }
  }
  
  /**
   * 在缓冲区中查找有效的包头位置
   * 有效的包头需要满足: 字节为 0xAA 且后续的命令字节是有效命令
   * @returns {number} 有效包头的位置，-1 表示未找到
   */
  findValidHeader() {
    for (let i = 0; i < this.receiveBuffer.length; i++) {
      if (this.receiveBuffer[i] === PRIVATE_HEADER) {
        // 检查是否有足够的数据来验证命令
        if (i + 5 < this.receiveBuffer.length) {
          const cmd = this.receiveBuffer[i + 5];
          if (VALID_CMDS.includes(cmd)) {
            return i;
          }
        } else {
          // 没有足够的数据验证，暂时认为这是有效的包头
          return i;
        }
      }
    }
    return -1;
  }
  
  /**
   * 处理解析后的私有协议数据包
   * @param {Object} packet - 解析后的数据包
   */
  handlePrivatePacket(packet) {
	console.log('packet',packet)
    // 只对非数据包打印日志
    if (packet.cmd !== PRIVATE_CMD.START_TRANSFER && 
        packet.cmd !== PRIVATE_CMD.RESEND_DATA &&
        packet.cmd !== AUDIO_STREAM_CMD.AUDIO_DATA) {
      console.log('[BLEFileTransfer] 收到命令:', '0x' + packet.cmd.toString(16), 
                  'dataLen:', packet.dataLen);
    }
    
    switch (packet.cmd) {
      // ========== 文件传输命令 (0x8007) ==========
      case PRIVATE_CMD.GET_FILE_LIST:
        this.handleFileListResponse(packet.data);
        break;
        
      case PRIVATE_CMD.REQUEST_FILE:
        this.handleFileInfoResponse(packet.data);
        break;
        
      case PRIVATE_CMD.START_TRANSFER:
        this.handleFileDataResponse(packet.data);
        break;
        
      case PRIVATE_CMD.RESEND_DATA:
        this.handleResendDataResponse(packet.data);
        break;
        
      case PRIVATE_CMD.TRANSFER_COMPLETE:
        this.handleTransferComplete(packet.data);
        break;
        
      case PRIVATE_CMD.FILE_RECEIVED:
        this.handleFileReceivedConfirm(packet.data);
        break;
        
      case PRIVATE_CMD.ERROR_REPORT:
        this.handleErrorReport(packet.data);
        break;
      
      // ========== 音频流命令 (0x8008) ==========
      case AUDIO_STREAM_CMD.AUDIO_DATA:
        this.handleAudioStreamData(packet.data);
        break;
        
      case AUDIO_STREAM_CMD.AUDIO_STOP:
        this.handleAudioStreamStop(packet.data);
        break;
        
      default:
        console.warn('[BLEFileTransfer] 未知命令:', '0x' + packet.cmd.toString(16));
    }
  }
  
  /**
   * 处理文件列表响应 (命令1响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleFileListResponse(data) {
    console.log('[BLEFileTransfer] 解析文件列表, 数据长度:', data.length);
    
    // 文件列表格式: 每个文件名占用4字节(时间戳)
    const fileList = [];
    
    // 确保有足够的数据
    if (data.length < 4) {
      console.log('[BLEFileTransfer] 文件列表为空或数据不足');
      if (this.onFileListReceived) {
        this.onFileListReceived(fileList);
      }
      return;
    }
		
    const view = new DataView(data.buffer, data.byteOffset);
    
    for (let i = 0; i + 3 < data.length; i += 4) {
      const timestamp = view.getUint32(i, true);
      if (timestamp > 0 && timestamp < 0xFFFFFFFF) {
        fileList.push({
          timestamp,
          fileName: timestampToFileName(timestamp) + '.ogg',
          displayName: timestampToFileName(timestamp)
        });
      }
    }
    
    console.log('[BLEFileTransfer] 文件列表:', fileList.length, '个文件');
    fileList.forEach(f => console.log('  -', f.fileName, '(timestamp:', f.timestamp, ')'));
    
    if (this.onFileListReceived) {
      this.onFileListReceived(fileList);
    }
  }
  
  /**
   * 处理文件信息响应 (命令2响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleFileInfoResponse(data) {
    // 文件信息格式: MD5(16字节二进制 或 32字节ASCII字符串) + 文件大小(4字节) + 文件总序号(4字节)
    if (data.length < 24) {
      console.error('[BLEFileTransfer] 文件信息数据长度不足:', data.length);
      return;
    }
    
    const view = new DataView(data.buffer, data.byteOffset);
    
    // 打印原始 MD5 数据用于调试
    const md5RawBytes = data.slice(0, 16);
    console.log('[BLEFileTransfer] MD5 原始字节:', Array.from(md5RawBytes).map(b => b.toString(16).padStart(2, '0')).join(' '));
    console.log('[BLEFileTransfer] MD5 作为ASCII:', String.fromCharCode(...md5RawBytes));
    
    // 判断 MD5 格式：如果前16字节都是可打印的十六进制字符(0-9, a-f, A-F)，则可能是32字节ASCII字符串
    const isAsciiHex = Array.from(md5RawBytes).every(b => 
      (b >= 0x30 && b <= 0x39) || // 0-9
      (b >= 0x41 && b <= 0x46) || // A-F
      (b >= 0x61 && b <= 0x66)    // a-f
    );
    
    let md5 = '';
    if (isAsciiHex && data.length >= 40) {
      // MD5 是 32 字节 ASCII 字符串格式
      const md5Ascii = data.slice(0, 32);
      md5 = String.fromCharCode(...md5Ascii).toLowerCase();
      console.log('[BLEFileTransfer] MD5 格式: 32字节ASCII字符串');
    } else {
      // MD5 是 16 字节二进制格式
      for (let i = 0; i < 16; i++) {
        md5 += md5RawBytes[i].toString(16).padStart(2, '0');
      }
      console.log('[BLEFileTransfer] MD5 格式: 16字节二进制');
    }
    
    // 文件大小 (4字节)
    const fileSize = view.getUint32(16, true);
    
    // 文件总序号/总包数 (4字节)
    // 注意: 设备返回的是 floor(fileSize / packetSize)，需要 +1 得到实际总包数
    const deviceTotalPackets = view.getUint32(20, true);
    const totalPackets = deviceTotalPackets + 1;  // 实际总包数 = 设备返回值 + 1
    
    const fileInfo = {
      md5,
      fileSize,
      totalPackets,
      packetSize: FILE_DATA_LEN
    };
    
    console.log('[BLEFileTransfer] 文件信息:');
    console.log('  MD5:', md5);
    console.log('  文件大小:', fileSize, 'bytes', '(', (fileSize / 1024).toFixed(2), 'KB)');
    console.log('  设备返回包数:', deviceTotalPackets, ', 实际总包数:', totalPackets);
    
    // 更新或创建当前传输状态
    if (!this.currentTransfer) {
      this.currentTransfer = {
        fileTimestamp: 0,
        startSeq: 0,
        receivedPackets: new Map(),
        totalPackets: 0,
        fileSize: 0,
        md5: '',
        startTime: Date.now()
      };
    }
    this.currentTransfer.md5 = md5;
    this.currentTransfer.fileSize = fileSize;
    this.currentTransfer.totalPackets = totalPackets;
    
    if (this.onFileInfoReceived) {
      this.onFileInfoReceived(fileInfo);
    }
  }
  
  /**
   * 处理文件数据响应 (命令3响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleFileDataResponse(data) {
    // 数据格式: Num(4字节) + Offset(4字节) + Filedata_len(2字节) + File_data(N字节)
    if (data.length < 10) {
      console.error('[BLEFileTransfer] 文件数据长度不足:', data.length);
      return;
    }
    
    const view = new DataView(data.buffer, data.byteOffset);
    
    const packetSeq = view.getUint32(0, true);      // 文件序号
    const offset = view.getUint32(4, true);         // 数据地址
    const dataLen = view.getUint16(8, true);        // 数据长度
    const fileData = data.slice(10, 10 + dataLen);  // 文件数据
    
    // 每100个包打印一次日志
    if (packetSeq % 100 === 0) {
      console.log('[BLEFileTransfer] 收到数据包 #' + packetSeq + ', offset:', offset, ', len:', dataLen);
    }
    
    // 存储数据包
    if (this.currentTransfer) {
      this.currentTransfer.receivedPackets.set(packetSeq, {
        seq: packetSeq,
        offset,
        data: fileData
      });
      
      // 从丢包记录中移除
      this.missingPackets.delete(packetSeq);
      
      // 计算进度
      const received = this.currentTransfer.receivedPackets.size;
      const total = this.currentTransfer.totalPackets || 1;
      const progress = Math.min(100, Math.round((received / total) * 100));
      
      if (this.onFileTransferProgress) {
        this.onFileTransferProgress({
          received,
          total,
          progress,
          currentSeq: packetSeq,
          bytesReceived: received * FILE_DATA_LEN
        });
      }
    }
    
    if (this.onFileDataReceived) {
      this.onFileDataReceived({
        seq: packetSeq,
        offset,
        dataLen,
        data: fileData
      });
    }
  }
  
  /**
   * 处理补发数据响应 (命令4响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleResendDataResponse(data) {
    // 格式与命令3响应相同，但打印补发包的详细信息
    if (data.length >= 10) {
      const view = new DataView(data.buffer, data.byteOffset);
      const packetSeq = view.getUint32(0, true);
      const offset = view.getUint32(4, true);
      const dataLen = view.getUint16(8, true);
      console.log('[BLEFileTransfer] 收到补发包: seq=', packetSeq, 'offset=', offset, 'len=', dataLen);
    }
    this.handleFileDataResponse(data);
  }
  
  /**
   * 处理传输完成通知 (命令5)
   * @param {Uint8Array} data - 响应数据
   */
  handleTransferComplete(data) {
    // 数据格式: 文件名时间戳(4字节)
    const view = new DataView(data.buffer, data.byteOffset);
    const fileTimestamp = view.getUint32(0, true);
    
    console.log('[BLEFileTransfer] 设备通知传输完成, timestamp:', fileTimestamp);
    
    // 检查是否有丢包
    if (this.currentTransfer) {
      const total = this.currentTransfer.totalPackets;
      const received = this.currentTransfer.receivedPackets.size;
      
      // 找出实际收到的最大包序号，用于确定实际总包数
      let maxSeq = -1;
      for (const seq of this.currentTransfer.receivedPackets.keys()) {
        if (seq > maxSeq) maxSeq = seq;
      }
      
      // 实际总包数 = max(设备返回的totalPackets, 最大包序号+1)
      // 因为包序号是0-based，所以如果收到了#200，说明至少有201个包
      const actualTotal = Math.max(total, maxSeq + 1);
      
      console.log('[BLEFileTransfer] 丢包检测: 设备totalPackets=', total, ', 最大包序号=', maxSeq, ', 实际总包数=', actualTotal);
      
      // 找出丢失的包（检查0到actualTotal-1）
      for (let i = 0; i < actualTotal; i++) {
        if (!this.currentTransfer.receivedPackets.has(i)) {
          this.missingPackets.add(i);
        }
      }
      
      if (this.missingPackets.size > 0) {
        console.log('[BLEFileTransfer] 检测到丢包:', this.missingPackets.size, '个');
        console.log('[BLEFileTransfer] 丢失的包序号:', Array.from(this.missingPackets).slice(0, 20));
        
        // 请求补发
        this.requestMissingPackets();
      } else {
        // 传输完成，组装文件
        this.assembleFile(fileTimestamp);
      }
    }
  }
  
  /**
   * 请求补发丢失的数据包 - 串行方式：请求一个，等待收到后再请求下一个
   * @param {number} timeout - 每个包的等待超时时间 (默认3000ms)
   * @param {number} maxRetryPerPacket - 每个包的最大重试次数 (默认3次)
   */
  async requestMissingPackets(timeout = 3000, maxRetryPerPacket = 3) {
    if (this.missingPackets.size === 0) {
      return;
    }
    
    // 防止并发调用
    if (this.isResending) {
      console.log('[BLEFileTransfer] 已有补发请求在进行中，跳过');
      return;
    }
    this.isResending = true;
    
    const missingArray = Array.from(this.missingPackets).sort((a, b) => a - b);
    console.log('[BLEFileTransfer] 开始串行请求补发', missingArray.length, '个包');
    
    let successCount = 0;
    let failedPackets = [];
    
    // 串行请求每个丢失的包
    for (let i = 0; i < missingArray.length; i++) {
      const seq = missingArray[i];
      
      // 检查是否已经永久跳过
      if (this.skippedPackets.has(seq)) {
        console.log('[BLEFileTransfer] 跳过包 #' + seq + '（已标记为永久跳过）');
        continue;
      }
      
      // 检查是否已经收到了（可能在等待过程中收到）
      if (this.currentTransfer?.receivedPackets.has(seq)) {
        console.log('[BLEFileTransfer] 包 #' + seq + ' 已收到，跳过');
        this.missingPackets.delete(seq);
        continue;
      }
      
      // 检查累计重试次数是否超过限制
      const totalRetries = this.packetRetryCount.get(seq) || 0;
      if (totalRetries >= this.maxRetryPerPacketTotal) {
        console.log('[BLEFileTransfer] ⚠️ 包 #' + seq + ' 重试' + totalRetries + '次仍失败，永久跳过');
        this.skippedPackets.add(seq);
        failedPackets.push(seq);
        continue;
      }
      
      let received = false;
      
      // 对每个包尝试多次
      for (let retry = 0; retry < maxRetryPerPacket && !received; retry++) {
        const currentTotal = (this.packetRetryCount.get(seq) || 0) + 1;
        this.packetRetryCount.set(seq, currentTotal);
        
        console.log('[BLEFileTransfer] 请求补发包 #' + seq + ' (累计第' + currentTotal + '次, ' + (i + 1) + '/' + missingArray.length + ')');
        
        // 检查是否超过总限制
        if (currentTotal >= this.maxRetryPerPacketTotal) {
          console.log('[BLEFileTransfer] ⚠️ 包 #' + seq + ' 达到最大重试次数，跳过');
          this.skippedPackets.add(seq);
          break;
        }
        
        const packet = this.requestResend(seq);
        if (this.sendCallback) {
          await this.sendCallback(packet);
        }
        
        // 等待设备发送数据（设备发 1KB 数据需要约 100ms）
        // 这里不能立即检查，要给设备时间发完
        await this.delay(200);
        
        // 等待这个包收到
        received = await this.waitForPacket(seq, timeout);
        
        if (received) {
          console.log('[BLEFileTransfer] ✓ 包 #' + seq + ' 收到');
          successCount++;
          this.missingPackets.delete(seq);
          this.packetRetryCount.delete(seq);  // 清除重试计数
        } else if (retry < maxRetryPerPacket - 1) {
          console.log('[BLEFileTransfer] ✗ 包 #' + seq + ' 超时，重试...');
        }
      }
      
      if (!received && !this.skippedPackets.has(seq)) {
        console.log('[BLEFileTransfer] ✗ 包 #' + seq + ' 本轮补发失败');
        failedPackets.push(seq);
      }
    }
    
    console.log('[BLEFileTransfer] 补发完成: 成功=' + successCount + ', 失败=' + failedPackets.length + ', 永久跳过=' + this.skippedPackets.size);
    
    // 清除互斥锁
    this.isResending = false;
    
    // 检查是否有未跳过的失败包
    const failedNotSkipped = failedPackets.filter(seq => !this.skippedPackets.has(seq));
    
    if (failedNotSkipped.length > 0) {
      // 还有未跳过的失败包，继续重试
      this.resendRetryCount++;
      if (this.resendRetryCount < this.maxResendRetries) {
        console.log('[BLEFileTransfer] 启动下一轮补发... (第' + (this.resendRetryCount + 1) + '/' + this.maxResendRetries + '轮)');
        // 延迟启动下一轮，给系统喘息时间
        setTimeout(() => this.startResendCheckTimer(), 500);
      } else {
        console.warn('[BLEFileTransfer] ⚠️ 达到最大补发轮数，强制完成');
        // 将所有剩余失败包标记为永久跳过
        for (const seq of failedNotSkipped) {
          this.skippedPackets.add(seq);
        }
        this.checkAndCompleteTransfer();
      }
    } else {
      // 所有失败的包都已被跳过或成功，完成传输
      this.checkAndCompleteTransfer();
    }
  }
  
  /**
   * 等待指定序号的包收到
   * @param {number} seq - 包序号
   * @param {number} timeout - 超时时间(ms)
   * @returns {Promise<boolean>} 是否收到
   */
  waitForPacket(seq, timeout) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      const checkInterval = 50; // 每50ms检查一次
      
      const check = () => {
        // 检查包是否已收到
        if (this.currentTransfer && this.currentTransfer.receivedPackets.has(seq)) {
          resolve(true);
          return;
        }
        
        // 检查是否超时
        if (Date.now() - startTime >= timeout) {
          resolve(false);
          return;
        }
        
        // 继续等待
        setTimeout(check, checkInterval);
      };
      
      check();
    });
  }
  
  /**
   * 检查并完成传输
   */
  checkAndCompleteTransfer() {
    if (!this.currentTransfer) return;
    
    const total = this.currentTransfer.totalPackets;
    let maxSeq = -1;
    for (const seq of this.currentTransfer.receivedPackets.keys()) {
      if (seq > maxSeq) maxSeq = seq;
    }
    const actualTotal = Math.max(total, maxSeq + 1);
    
    // 检查是否所有包都收到了（排除永久跳过的包）
    let missingNotSkipped = [];
    for (let i = 0; i < actualTotal; i++) {
      if (!this.currentTransfer.receivedPackets.has(i)) {
        if (!this.skippedPackets.has(i)) {
          missingNotSkipped.push(i);
        }
      }
    }
    
    if (missingNotSkipped.length === 0) {
      // 没有未跳过的丢包，可以尝试组装
      if (this.skippedPackets.size > 0) {
        console.warn('[BLEFileTransfer] ⚠️ 有' + this.skippedPackets.size + '个包被永久跳过:', Array.from(this.skippedPackets));
        console.log('[BLEFileTransfer] 尝试组装文件（可能不完整，MD5校验可能失败）');
      } else {
        console.log('[BLEFileTransfer] 所有包都收到，组装文件');
      }
      const fileTimestamp = this.currentTransfer.fileTimestamp || Math.floor(Date.now() / 1000);
      this.assembleFile(fileTimestamp);
    }
  }
  
  /**
   * 启动补发完成检测定时器
   */
  startResendCheckTimer() {
    // 清除之前的定时器
    if (this.resendCheckTimer) {
      clearInterval(this.resendCheckTimer);
    }
    
    let lastReceivedCount = this.currentTransfer?.receivedPackets.size || 0;
    let stableCount = 0;
    // 注意: 使用成员变量 this.resendRetryCount，不要在这里重置！
    
    this.resendCheckTimer = setInterval(async () => {
      if (!this.currentTransfer) {
        clearInterval(this.resendCheckTimer);
        return;
      }
      
      const currentCount = this.currentTransfer.receivedPackets.size;
      
      // 检查是否所有包都收齐了
      const total = this.currentTransfer.totalPackets;
      let maxSeq = -1;
      for (const seq of this.currentTransfer.receivedPackets.keys()) {
        if (seq > maxSeq) maxSeq = seq;
      }
      const actualTotal = Math.max(total, maxSeq + 1);
      
      // 检查是否有缺失的包
      this.missingPackets.clear();
      for (let i = 0; i < actualTotal; i++) {
        if (!this.currentTransfer.receivedPackets.has(i)) {
          this.missingPackets.add(i);
        }
      }
      const missingCount = this.missingPackets.size;
      
      if (missingCount === 0 && currentCount >= actualTotal) {
        // 所有包都收齐了，自动完成传输
        console.log('[BLEFileTransfer] 补发数据全部收到，自动完成传输');
        clearInterval(this.resendCheckTimer);
        this.resendCheckTimer = null;
        
        // 获取文件时间戳
        const fileTimestamp = this.currentTransfer.fileTimestamp || 0;
        this.assembleFile(fileTimestamp);
        return;
      }
      
      // 检查数据是否稳定（连续3次检查数量不变）
      if (currentCount === lastReceivedCount) {
        stableCount++;
        if (stableCount >= 3 && missingCount > 0) {
          console.log('[BLEFileTransfer] 补发数据接收停滞，还缺', missingCount, '个包:', Array.from(this.missingPackets).slice(0, 10));
          
          // 自动重试请求缺失的包
          if (this.resendRetryCount < this.maxResendRetries) {
            this.resendRetryCount++;
            stableCount = 0;
            console.log('[BLEFileTransfer] 自动重试请求缺失包 (第', this.resendRetryCount, '/', this.maxResendRetries, '次)');
            
            // 暂停定时器，重新请求
            clearInterval(this.resendCheckTimer);
            this.resendCheckTimer = null;
            
            // 重新请求缺失的包
            await this.requestMissingPackets(3, 1000); // 更小的批次，更长的延迟
          } else {
            console.log('[BLEFileTransfer] 重试次数已用完 (', this.resendRetryCount, '/', this.maxResendRetries, ')，停止重试');
            console.log('[BLEFileTransfer] 缺失的包:', Array.from(this.missingPackets));
            clearInterval(this.resendCheckTimer);
            this.resendCheckTimer = null;
            
            // 触发错误回调，让用户决定是手动完成还是取消
            if (this.onError) {
              this.onError({
                code: 'RESEND_FAILED',
                message: `补发失败，仍有 ${missingCount} 个包未收到`,
                missingPackets: Array.from(this.missingPackets)
              });
            }
          }
        }
      } else {
        stableCount = 0;
        lastReceivedCount = currentCount;
      }
    }, 500); // 每500ms检查一次
  }
  
  /**
   * 手动完成传输（用于设备没有发送0x84或补发后完成的情况）
   */
  manualCompleteTransfer() {
    if (!this.currentTransfer) {
      console.error('[BLEFileTransfer] 没有进行中的传输');
      return;
    }
    
    const received = this.currentTransfer.receivedPackets.size;
    console.log('[BLEFileTransfer] 手动完成传输, 已接收包数:', received);
    
    // 使用保存的文件时间戳，如果没有则使用当前时间
    const fileTimestamp = this.currentTransfer.fileTimestamp || Math.floor(Date.now() / 1000);
    
    // 直接组装文件，不检查丢包
    this.assembleFile(fileTimestamp);
  }
  
  /**
   * 检查并补发丢失的包
   * @returns {number} 丢失的包数量
   */
  checkMissingPackets() {
    if (!this.currentTransfer) {
      console.log('[BLEFileTransfer] 没有进行中的传输');
      return 0;
    }
    
    const total = this.currentTransfer.totalPackets;
    const received = this.currentTransfer.receivedPackets.size;
    
    // 找出丢失的包
    this.missingPackets.clear();
    for (let i = 0; i < total; i++) {
      if (!this.currentTransfer.receivedPackets.has(i)) {
        this.missingPackets.add(i);
      }
    }
    
    console.log('[BLEFileTransfer] 检查结果: 收到', received, '/', total, '包，丢失', this.missingPackets.size, '包');
    
    if (this.missingPackets.size > 0 && this.missingPackets.size < 100) {
      console.log('[BLEFileTransfer] 丢失的包序号:', Array.from(this.missingPackets));
    }
    
    return this.missingPackets.size;
  }
  
  /**
   * 组装完整文件
   * @param {number} fileTimestamp - 文件时间戳
   */
  assembleFile(fileTimestamp) {
    if (!this.currentTransfer) {
      console.error('[BLEFileTransfer] 没有进行中的传输');
      return;
    }
    
    const { receivedPackets, totalPackets, md5: expectedMd5 } = this.currentTransfer;
    let { fileSize } = this.currentTransfer;
    
    // 按序号排序
    const sortedPackets = Array.from(receivedPackets.values())
      .sort((a, b) => a.seq - b.seq);
    
    // 打印调试信息
    console.log('[BLEFileTransfer] 组装文件调试信息:');
    console.log('  设备返回 fileSize:', fileSize);
    console.log('  设备返回 totalPackets:', totalPackets);
    console.log('  实际收到包数:', sortedPackets.length);
    if (sortedPackets.length > 0) {
      console.log('  第一个包: seq=', sortedPackets[0].seq, 'offset=', sortedPackets[0].offset, 'len=', sortedPackets[0].data.length);
      const lastPkt = sortedPackets[sortedPackets.length - 1];
      console.log('  最后一个包: seq=', lastPkt.seq, 'offset=', lastPkt.offset, 'len=', lastPkt.data.length);
    }
    
    // 计算需要的缓冲区大小（根据最后一个包的 offset + 数据长度）
    let maxOffset = 0;
    sortedPackets.forEach(p => {
      const endOffset = p.offset + p.data.length;
      if (endOffset > maxOffset) maxOffset = endOffset;
    });
    
    // 使用 fileSize 或 maxOffset 中较大的作为缓冲区大小
    const bufferSize = Math.max(fileSize, maxOffset);
    console.log('  计算的最大偏移:', maxOffset, ', 缓冲区大小:', bufferSize);
    
    // 如果没有获取到文件大小，使用计算出的最大偏移
    if (fileSize === 0) {
      console.log('[BLEFileTransfer] 使用计算的偏移作为文件大小:', maxOffset);
      fileSize = maxOffset;
    }
    
    // 组装文件数据 - 使用每个包的 offset 字段放置数据（而不是顺序拼接）
    const fileData = new Uint8Array(bufferSize);
    sortedPackets.forEach(p => {
      // 使用包的 offset 字段确定数据位置
      if (p.offset + p.data.length <= bufferSize) {
        fileData.set(p.data, p.offset);
      } else {
        console.warn('[BLEFileTransfer] 包数据超出缓冲区范围: seq=', p.seq, 'offset=', p.offset, 'len=', p.data.length);
      }
    });
    
    // 截取实际文件大小
    const actualFileData = fileSize > 0 ? fileData.slice(0, fileSize) : fileData;
    console.log('  实际截取大小:', actualFileData.length);
    
    // 计算接收数据的 MD5
    const calculatedMd5 = calculateMD5(actualFileData);
    
    // MD5 校验
    let md5Verified = false;
    if (expectedMd5 && expectedMd5.length === 32) {
      md5Verified = (calculatedMd5.toLowerCase() === expectedMd5.toLowerCase());
      console.log('[BLEFileTransfer] MD5 校验:');
      console.log('  期望 MD5:', expectedMd5);
      console.log('  计算 MD5:', calculatedMd5);
      console.log('  校验结果:', md5Verified ? '✓ 校验通过' : '✗ 校验失败');
      
      if (!md5Verified) {
        console.error('[BLEFileTransfer] ⚠️ MD5 校验失败! 文件可能已损坏');
      }
    } else {
      console.log('[BLEFileTransfer] MD5 校验: 无期望值，跳过校验');
      console.log('  计算 MD5:', calculatedMd5);
    }
    
    const duration = Date.now() - this.currentTransfer.startTime;
    const speed = fileSize > 0 ? (fileSize / 1024) / (duration / 1000) : 0;
    
    // 计算实际总包数（基于最大包序号）
    let maxSeq = -1;
    for (const p of sortedPackets) {
      if (p.seq > maxSeq) maxSeq = p.seq;
    }
    const actualTotalPackets = Math.max(totalPackets, maxSeq + 1);
    
    console.log('[BLEFileTransfer] 文件组装完成:');
    console.log('  文件大小:', fileSize, 'bytes', '(', (fileSize / 1024).toFixed(2), 'KB)');
    console.log('  接收包数:', receivedPackets.size, '/', actualTotalPackets);
    console.log('  传输耗时:', duration, 'ms');
    console.log('  传输速度:', speed.toFixed(2), 'KB/s');
    
    // 发送确认
    const confirmPacket = this.confirmFileReceived(fileTimestamp);
    if (this.sendCallback) {
      this.sendCallback(confirmPacket);
    }
    
    if (this.onFileTransferComplete) {
      this.onFileTransferComplete({
        timestamp: fileTimestamp,
        fileName: timestampToFileName(fileTimestamp) + '.ogg',
        fileSize,
        md5: calculatedMd5,
        expectedMd5: expectedMd5 || '',
        md5Verified,
        data: actualFileData,
        duration,
        speed: speed.toFixed(2)
      });
    }
    
    // 清理状态
    this.currentTransfer = null;
  }
  
  /**
   * 处理文件接收确认响应 (命令6响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleFileReceivedConfirm(data) {
    const view = new DataView(data.buffer, data.byteOffset);
    const fileTimestamp = view.getUint32(0, true);
    
    console.log('[BLEFileTransfer] 设备确认文件已删除, 可以进行下一个文件传输');
    console.log('[BLEFileTransfer] 已删除文件:', timestampToFileName(fileTimestamp) + '.ogg');
  }
  
  /**
   * 处理错误报告 (命令7)
   * @param {Uint8Array} data - 响应数据
   */
  handleErrorReport(data) {
    const errorCode = data[0];
    let errorMsg = '';
    
    switch (errorCode) {
      case FILE_ERROR.LIST_EMPTY:
        errorMsg = '文件列表为空，没有文件';
        break;
      case FILE_ERROR.FILE_NOT_EXIST:
        errorMsg = '请求的文件不存在';
        break;
      case FILE_ERROR.SEQ_ERROR:
        errorMsg = '请求的文件序号错误';
        break;
      default:
        errorMsg = '未知错误: ' + errorCode;
    }
    
    console.error('[BLEFileTransfer] 设备报告错误:', errorMsg);
    
    if (this.onError) {
      this.onError({
        code: errorCode,
        message: errorMsg
      });
    }
  }
  
  /**
   * 延迟函数
   * @param {number} ms - 毫秒
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  /**
   * 重置传输状态
   */
  reset() {
    this.currentTransfer = null;
    this.receiveBuffer = new Uint8Array(0);
    this.missingPackets.clear();
    this.resendRetryCount = 0;  // 重置补发重试计数器
    this.packetRetryCount.clear();  // 清除单包重试计数
    this.skippedPackets.clear();    // 清除永久跳过列表
    this.isResending = false;       // 清除互斥锁
    this.audioStreamActive = false;
    this.audioStreamBuffer = [];
    
    // 清除补发检查定时器
    if (this.resendCheckTimer) {
      clearInterval(this.resendCheckTimer);
      this.resendCheckTimer = null;
    }
    
    console.log('[BLEFileTransfer] 状态已重置');
  }
  
  /**
   * 获取当前传输进度
   * @returns {Object|null} 进度信息
   */
  getProgress() {
    if (!this.currentTransfer) {
      return null;
    }
    
    const { receivedPackets, totalPackets, fileSize } = this.currentTransfer;
    const received = receivedPackets.size;
    const progress = totalPackets > 0 ? Math.round((received / totalPackets) * 100) : 0;
    
    return {
      received,
      total: totalPackets,
      progress,
      fileSize,
      bytesReceived: received * FILE_DATA_LEN
    };
  }
  
  // ==================== 音频流功能 (0x8008 私有协议) ====================
  
  /**
   * 开始音频流传输
   * @returns {Uint8Array} 请求数据包 (用于通过 0x8008 发送)
   */
  startAudioStream() {
    console.log('[BLEFileTransfer] 请求开启音频流');
    
    // 重置音频流缓冲区 (不设置 audioStreamActive，等设备确认后再设置)
    this.audioStreamBuffer = [];
    
    // 构建请求数据: 命令(1byte) + 长度(2byte) + data(1byte: 1=开启)
    const packet = new Uint8Array(4);
    packet[0] = AUDIO_STREAM_CMD.AUDIO_DATA;  // 0x70
    packet[1] = 0x01;  // 长度低字节
    packet[2] = 0x00;  // 长度高字节
    packet[3] = 0x01;  // data: 1 = 开启音频流
    
    // 不在这里触发回调，等设备返回确认或音频数据后再触发
    
    return packet;
  }
  
  /**
   * 停止音频流传输
   * @returns {Uint8Array} 请求数据包 (用于通过 0x8008 发送)
   */
  stopAudioStream() {
    console.log('[BLEFileTransfer] 请求停止音频流');
    
    // 构建请求数据: 命令(1byte) + 长度(2byte) + data(1byte: 0=停止)
    const packet = new Uint8Array(4);
    packet[0] = AUDIO_STREAM_CMD.AUDIO_DATA;  // 0x70
    packet[1] = 0x01;  // 长度低字节
    packet[2] = 0x00;  // 长度高字节
    packet[3] = 0x00;  // data: 0 = 停止音频流
    
    return packet;
  }
  
  /**
   * 处理音频流数据包 (0x8008 payload)
   * 格式: cmd(1) + len(2) + data(len)
   * @param {Uint8Array} packet - 收到的数据包
   */
  handleAudioStreamPacket(packet) {
    if (!packet || packet.length < 3) {
      console.log('[BLEFileTransfer] 音频流数据包太短:', packet?.length);
      return;
    }
    
    const cmd = packet[0];
    const dataLen = packet[1] | (packet[2] << 8);
    const data = packet.slice(3, 3 + dataLen);
    
    console.log('[BLEFileTransfer] 音频流命令:', '0x' + cmd.toString(16), '数据长度:', dataLen);
    
    switch (cmd) {
      case AUDIO_STREAM_CMD.AUDIO_DATA:  // 0x70
        this.handleAudioStreamData(data);
        break;
      case AUDIO_STREAM_CMD.AUDIO_STOP:  // 0x71
        this.handleAudioStreamStop(data);
        break;
      default:
        console.log('[BLEFileTransfer] 未知音频流命令:', '0x' + cmd.toString(16));
    }
  }
  
  /**
   * 处理音频流数据 (命令 0x70 响应)
   * @param {Uint8Array} data - 音频数据
   */
  handleAudioStreamData(data) {
    // 检查是否是开启/停止确认
    if (data.length === 1) {
      if (data[0] === 0x01) {
        console.log('[BLEFileTransfer] 设备确认: 音频流已开启');
        this.audioStreamActive = true;
        if (this.onAudioStreamStart) {
          this.onAudioStreamStart();
        }
        return;
      } else if (data[0] === 0x00) {
        console.log('[BLEFileTransfer] 设备确认: 音频流已停止');
        this.handleAudioStreamStop(data);
        return;
      }
    }
    
    if (!this.audioStreamActive) {
      console.log('[BLEFileTransfer] 收到音频数据, 自动激活音频流');
      this.audioStreamActive = true;
      if (this.onAudioStreamStart) {
        this.onAudioStreamStart();
      }
    }
    
    // 将音频数据添加到缓冲区
    this.audioStreamBuffer.push(new Uint8Array(data));
    
    // 触发回调
    if (this.onAudioStreamData) {
      this.onAudioStreamData({
        data: data,
        bufferSize: this.audioStreamBuffer.length,
        totalBytes: this.audioStreamBuffer.reduce((sum, buf) => sum + buf.length, 0)
      });
    }
  }
  
  /**
   * 处理音频流停止 (命令 0x71 响应)
   * @param {Uint8Array} data - 响应数据
   */
  handleAudioStreamStop(data) {
    console.log('[BLEFileTransfer] 设备停止音频流传输');
    
    // 检查响应数据
    if (data.length >= 1) {
      console.log('[BLEFileTransfer] 停止响应数据:', data[0]);
    }
    
    this.audioStreamActive = false;
    
    // 计算总接收数据量
    const totalBytes = this.audioStreamBuffer.reduce((sum, buf) => sum + buf.length, 0);
    console.log('[BLEFileTransfer] 音频流总接收:', totalBytes, 'bytes');
    
    // 触发回调
    if (this.onAudioStreamStop) {
      this.onAudioStreamStop({
        totalBytes,
        bufferCount: this.audioStreamBuffer.length
      });
    }
  }
  
  /**
   * 获取音频流缓冲区数据
   * @returns {Uint8Array} 合并后的音频数据
   */
  getAudioStreamData() {
    if (this.audioStreamBuffer.length === 0) {
      return new Uint8Array(0);
    }
    
    // 计算总长度
    const totalLen = this.audioStreamBuffer.reduce((sum, buf) => sum + buf.length, 0);
    
    // 合并所有数据
    const result = new Uint8Array(totalLen);
    let offset = 0;
    for (const buf of this.audioStreamBuffer) {
      result.set(buf, offset);
      offset += buf.length;
    }
    
    return result;
  }
  
  /**
   * 清空音频流缓冲区
   */
  clearAudioStreamBuffer() {
    this.audioStreamBuffer = [];
    console.log('[BLEFileTransfer] 音频流缓冲区已清空');
  }
  
  /**
   * 检查音频流是否活跃
   * @returns {boolean} 是否活跃
   */
  isAudioStreamActive() {
    return this.audioStreamActive;
  }
}

// 导出
export {
  BLEFileTransfer,
  PRIVATE_CMD,
  AUDIO_STREAM_CMD,
  FILE_ERROR,
  FILE_DATA_LEN,
  calculateCRC32,
  calculateMD5,
  timestampToFileName
};

export default BLEFileTransfer;
