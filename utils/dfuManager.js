/**
 * DFU (Device Firmware Update) 管理器
 * 用于蓝牙固件升级
 * 
 * 正确的升级流程 (被动响应模式):
 * Step 1: 主机发送 0x0008 REQ → 进入Bootloader
 * Step 2: 收到 0x0008 ACK → 等待设备请求
 * Step 3: 收到 0x0009 REQ (设备请求文件) → 响应 0x0009 ACK (文件信息)
 * Step 4: 收到 0x000B REQ (设备请求切片) → 响应 0x000B ACK (切片数据)
 *         (循环直到所有切片发送完)
 * Step 5: 收到 0x000C REQ (传输完成) → 响应 0x000C ACK (确认校验)
 *         升级成功!
 * 
 * 关键: 主机只主动发送 0x0008，其他都是被动响应设备请求
 */

import { MSG_ID, FRAME_TYPE, ACK_CODE, CFTypeConverter, CFDL_MSG_LEN } from './cfdlink.min.js';

// DFU 状态
const DFU_STATE = {
  IDLE: 0,            // 空闲
  ENTERING_BOOT: 1,   // 正在进入Bootloader
  WAITING_REQUEST: 2, // 等待设备请求
  TRANSFERRING: 3,    // 传输切片中
  VERIFYING: 4,       // 校验中
  SUCCESS: 5,         // 成功
  FAILED: 6           // 失败
};

// 文件请求类型
const FILE_REQUEST_TYPE = {
  NORMAL: 0,      // 普通文件
  UPGRADE: 1,     // 升级文件
  ATTRIBUTE: 2,   // 属性描述文件
  MARK: 3         // 标记文件
};

// 切片对齐
const SLICE_ALIGN = {
  BIT_8: 0,
  BIT_16: 1,
  BIT_32: 2,
  BIT_64: 3,
  BIT_128: 4,
  BIT_256: 5,
  BIT_512: 6,
  BIT_1024: 7
};

/**
 * 计算实际切片大小
 * @param requestedSliceSize - 设备请求的切片大小
 * @param ability - 信道能力 (从心跳包获取)
 * @param alignBits - 对齐位数 (0-7)
 * @returns 计算后的切片大小
 */
function calculateSliceSize(requestedSliceSize, ability, alignBits) {
  // 1. 取 ability 和 requestedSliceSize 的最小值
  let sliceSize = Math.min(ability, requestedSliceSize);
  
  // 2. 不可以大于 CFDL_MSG_LEN
  sliceSize = Math.min(sliceSize, CFDL_MSG_LEN);
  
  // 3. 减去5（帧头：ack(1) + index(4) = 5字节）
  sliceSize -= 5;
  
  // 4. 按对齐要求对齐
  const alignLen = 1 << alignBits;
  sliceSize = sliceSize - (sliceSize % alignLen);
  
  return sliceSize;
}

/**
 * 计算总切片数
 * @param fileSize - 文件大小
 * @param sliceSize - 切片大小
 * @returns 总切片数
 */
function calculateSliceTotal(fileSize, sliceSize) {
  if (sliceSize <= 0) return 0;
  return Math.ceil(fileSize / sliceSize);
}

/**
 * DFU 管理器类
 */
class DFUManager {
  constructor(bleManager) {
    this.bleManager = bleManager;
    this.state = DFU_STATE.IDLE;
    
    // 文件数据
    this.fileData = null;
    this.fileName = '';
    this.fileSize = 0;
    this.checksum = 0;
    
    // 传输参数
    this.deviceSliceSize = 0;     // 设备请求的切片大小
    this.deviceAlignBits = 6;     // 设备要求的对齐位数 (默认512bit=6)
    this.channelAbility = 0;      // 信道能力
    
    // 计算后的参数
    this.commSliceSize = 0;       // 实际通讯切片大小
    this.sliceTotal = 0;          // 总切片数
    this.currentSlice = 0;        // 当前切片索引
    
    // 目标设备
    this.targetId = null;
    
    // 回调函数
    this.onProgress = null;
    this.onStateChange = null;
    this.onComplete = null;
    this.onError = null;
    
    // 超时控制
    this.timeout = 30000;  // 30秒超时
    this.timeoutTimer = null;
    
    // 消息处理器绑定
    this._messageHandler = null;
    this._originalCallback = null;
  }
  
  /**
   * 开始固件升级
   * @param targetId - 目标设备ID
   * @param fileData - 固件文件数据 (ArrayBuffer 或 Uint8Array)
   * @param fileName - 文件名 (可选)
   */
  async startUpgrade(targetId, fileData, fileName = 'update.dfu') {
    if (this.state !== DFU_STATE.IDLE && this.state !== DFU_STATE.FAILED) {
      throw new Error('升级正在进行中');
    }
    
    this.targetId = targetId;
    this.fileName = fileName;
    this.fileData = fileData instanceof Uint8Array ? fileData : new Uint8Array(fileData);
    this.fileSize = this.fileData.length;
    this.currentSlice = 0;
    
    // 保存信道能力（从设备心跳包获取）
    const cfdlink = this.bleManager.cfdlink;
    const key = `${targetId.vid}-${targetId.pid}-${targetId.chid}`;
    const targetNode = cfdlink.routeTable.get(key);
    if (targetNode && targetNode.ability) {
      this.channelAbility = targetNode.ability;
      console.log('=== DFU 获取信道能力 ===', { ability: this.channelAbility });
    } else {
      this.channelAbility = CFDL_MSG_LEN;
      console.log('=== DFU 使用默认信道能力 ===', { ability: this.channelAbility });
    }
    
    // 计算校验和
    this.checksum = this.calculateChecksum(this.fileData);
    
    console.log('=== DFU 开始升级 ===', {
      targetId,
      fileName,
      fileSize: this.fileSize,
      checksum: '0x' + this.checksum.toString(16).toUpperCase(),
      channelAbility: this.channelAbility
    });
    
    // 停止心跳，避免干扰数据传输
    this.bleManager.stopHeartbeat();
    console.log('=== DFU 已停止心跳 ===');
    
    // 注册消息处理器
    this._registerMessageHandler();
    
    // Step 1: 发送进入Bootloader命令
    this._setState(DFU_STATE.ENTERING_BOOT);
    await this._enterBootloader();
  }
  
  /**
   * 取消升级
   */
  cancel() {
    this._clearTimeout();
    this._unregisterMessageHandler();
    this._setState(DFU_STATE.IDLE);
    
    // 恢复心跳
    this.bleManager.startHeartbeat();
    console.log('=== DFU 升级已取消，已恢复心跳 ===');
  }
  
  /**
   * 计算校验和
   */
  calculateChecksum(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i];
    }
    return sum >>> 0;
  }
  
  /**
   * Step 1: 发送进入Bootloader命令 (0x0008 REQ)
   */
  async _enterBootloader() {
    console.log('=== DFU Step 1: 发送进入Bootloader (0x0008 REQ) ===');
    this._startTimeout();
    
    const cfdlink = this.bleManager.cfdlink;
    const msg = cfdlink.file.bootload(this.targetId);
    await this.bleManager.sendCFDLinkMessage(msg);
  }
  
  /**
   * Step 3: 响应设备的文件请求 (0x0009 ACK)
   * @param msg - 设备发来的 0x0009 REQ 消息
   */
  async _respondFileRequest(msg) {
    console.log('=== DFU Step 3: 响应文件请求 (0x0009 ACK) ===');
    this._startTimeout();
    
    // 解析设备请求: type(1) + sliceSize(2)
    if (msg.payload.length >= 3) {
      const type = msg.payload[0];
      const view = new DataView(msg.payload.buffer, msg.payload.byteOffset);
      this.deviceSliceSize = view.getUint16(1, true);
      this.deviceAlignBits = (type >> 4) & 0x07;  // 高4位是对齐
      
      console.log('=== DFU 设备请求参数 ===', {
        type: '0x' + type.toString(16),
        deviceSliceSize: this.deviceSliceSize,
        alignBits: this.deviceAlignBits
      });
    }
    
    // 计算实际切片大小
    this.commSliceSize = calculateSliceSize(
      this.deviceSliceSize,
      this.channelAbility,
      this.deviceAlignBits
    );
    
    // 计算总切片数
    this.sliceTotal = calculateSliceTotal(this.fileSize, this.commSliceSize);
    
    console.log('=== DFU 切片计算结果 ===', {
      deviceSliceSize: this.deviceSliceSize,
      channelAbility: this.channelAbility,
      alignBits: this.deviceAlignBits,
      commSliceSize: this.commSliceSize,
      fileSize: this.fileSize,
      sliceTotal: this.sliceTotal
    });
    
    // 构建响应: ack(1) + fileSize(4) + sliceSize(2) + sliceTotal(4)
    const payload = new Uint8Array(11);
    payload[0] = ACK_CODE.SUCCESS;
    CFTypeConverter.writeUint32(payload, 1, this.fileSize);
    CFTypeConverter.writeUint16(payload, 5, this.commSliceSize);
    CFTypeConverter.writeUint32(payload, 7, this.sliceTotal);
    
    const cfdlink = this.bleManager.cfdlink;
    const response = cfdlink.buildMessage({
      type: FRAME_TYPE.ACK,
      dst: this.targetId,
      msid: MSG_ID.FILE_REQUEST,
      payload: payload
    });
    
    await this.bleManager.sendCFDLinkMessage(response);
    
    // 进入传输状态
    this._setState(DFU_STATE.TRANSFERRING);
  }
  
  /**
   * Step 4: 响应设备的切片请求 (0x000B ACK)
   * @param msg - 设备发来的 0x000B REQ 消息
   */
  async _respondSliceRequest(msg) {
    this._startTimeout();
    
    // 解析设备请求的切片索引
    const view = new DataView(msg.payload.buffer, msg.payload.byteOffset);
    const requestIndex = view.getUint32(0, true);
    
    this.currentSlice = requestIndex;
    this._updateProgress();
    
    if (requestIndex % 50 === 0 || requestIndex === this.sliceTotal - 1) {
      console.log(`=== DFU Step 4: 响应切片请求 ${requestIndex}/${this.sliceTotal} ===`);
    }
    
    // 计算切片数据
    const startOffset = requestIndex * this.commSliceSize;
    const endOffset = Math.min(startOffset + this.commSliceSize, this.fileSize);
    const sliceData = this.fileData.slice(startOffset, endOffset);
    
    // 构建响应: ack(1) + index(4) + data(N)
    const payload = new Uint8Array(5 + sliceData.length);
    payload[0] = ACK_CODE.SUCCESS;
    CFTypeConverter.writeUint32(payload, 1, requestIndex);
    payload.set(sliceData, 5);
    
    const cfdlink = this.bleManager.cfdlink;
    const response = cfdlink.buildMessage({
      type: FRAME_TYPE.ACK,
      dst: this.targetId,
      msid: MSG_ID.FILE_DATA,
      payload: payload
    });
    
    await this.bleManager.sendCFDLinkMessage(response);
  }
  
  /**
   * Step 5: 响应设备的传输完成请求 (0x000C ACK)
   * @param msg - 设备发来的 0x000C REQ 消息
   */
  async _respondEndRequest(msg) {
    console.log('=== DFU Step 5: 响应传输完成 (0x000C ACK) ===');
    this._setState(DFU_STATE.VERIFYING);
    
    // 构建响应: ack(1) + checksum(4)
    const payload = new Uint8Array(5);
    payload[0] = ACK_CODE.SUCCESS;
    CFTypeConverter.writeUint32(payload, 1, this.checksum);
    
    console.log('=== DFU 发送校验和 ===', {
      checksum: '0x' + this.checksum.toString(16).toUpperCase()
    });
    
    const cfdlink = this.bleManager.cfdlink;
    const response = cfdlink.buildMessage({
      type: FRAME_TYPE.ACK,
      dst: this.targetId,
      msid: MSG_ID.FILE_END,
      payload: payload
    });
    
    await this.bleManager.sendCFDLinkMessage(response);
    
    // 升级成功
    this._handleSuccess();
  }
  
  /**
   * 处理收到的消息
   */
  _handleMessage(msg) {
    // 只处理来自目标设备的消息
    if (!this.targetId) return;
    if (msg.src.vid !== this.targetId.vid || 
        msg.src.pid !== this.targetId.pid || 
        msg.src.chid !== this.targetId.chid) {
      return;
    }
    
    this._clearTimeout();
    
    console.log('=== DFU 收到消息 ===', {
      type: ['REQ', 'ACK', 'DAT', 'RESI'][msg.type] || msg.type,
      msid: '0x' + msg.msid.toString(16).padStart(4, '0'),
      payloadLen: msg.payload?.length
    });
    
    switch (msg.msid) {
      case MSG_ID.FILE_BOOTLOAD:  // 0x0008
        this._handleBootloadResponse(msg);
        break;
        
      case MSG_ID.FILE_REQUEST:   // 0x0009
        this._handleFileRequest(msg);
        break;
        
      case MSG_ID.FILE_DATA:      // 0x000B
        this._handleFileDataRequest(msg);
        break;
        
      case MSG_ID.FILE_END:       // 0x000C
        this._handleFileEndRequest(msg);
        break;
    }
  }
  
  /**
   * Step 2: 处理Bootloader响应 (0x0008 ACK)
   */
  _handleBootloadResponse(msg) {
    if (msg.type !== FRAME_TYPE.ACK) return;
    
    const ack = msg.payload[0];
    console.log('=== DFU Step 2: 收到Bootloader响应 ===', { ack });
    
    if (ack === ACK_CODE.SUCCESS) {
      // 成功进入Bootloader，等待设备发送文件请求
      this._setState(DFU_STATE.WAITING_REQUEST);
      this._startTimeout();
      console.log('=== DFU 等待设备发送文件请求 (0x0009 REQ) ===');
    } else {
      this._handleError(`进入Bootloader失败: ACK=${ack}`);
    }
  }
  
  /**
   * Step 3: 处理设备的文件请求 (0x0009 REQ)
   */
  _handleFileRequest(msg) {
    if (msg.type === FRAME_TYPE.REQ) {
      // 设备请求文件信息，响应 ACK
      this._respondFileRequest(msg);
    }
  }
  
  /**
   * Step 4: 处理设备的切片请求 (0x000B REQ)
   */
  _handleFileDataRequest(msg) {
    if (msg.type === FRAME_TYPE.REQ) {
      // 设备请求切片数据，响应 ACK
      this._respondSliceRequest(msg);
    }
  }
  
  /**
   * Step 5: 处理设备的传输完成请求 (0x000C REQ)
   */
  _handleFileEndRequest(msg) {
    if (msg.type === FRAME_TYPE.REQ) {
      // 设备请求确认传输完成，响应 ACK
      this._respondEndRequest(msg);
    }
  }
  
  /**
   * 处理升级成功
   */
  _handleSuccess() {
    this._clearTimeout();
    this._unregisterMessageHandler();
    this._setState(DFU_STATE.SUCCESS);
    
    // 恢复心跳
    this.bleManager.startHeartbeat();
    console.log('=== DFU 升级成功! 已恢复心跳 ===');
    
    if (this.onComplete) {
      this.onComplete({
        success: true,
        message: '固件升级成功'
      });
    }
  }
  
  /**
   * 处理错误
   */
  _handleError(message) {
    this._clearTimeout();
    this._unregisterMessageHandler();
    this._setState(DFU_STATE.FAILED);
    
    // 恢复心跳
    this.bleManager.startHeartbeat();
    console.error('=== DFU 升级失败 ===', message, '已恢复心跳');
    
    if (this.onError) {
      this.onError({
        success: false,
        message: message
      });
    }
  }
  
  /**
   * 更新进度
   */
  _updateProgress() {
    const progress = Math.floor((this.currentSlice / this.sliceTotal) * 100);
    
    if (this.onProgress) {
      this.onProgress({
        stage: 'transfer',
        current: this.currentSlice,
        total: this.sliceTotal,
        progress: progress,
        message: `传输中: ${this.currentSlice}/${this.sliceTotal} (${progress}%)`
      });
    }
  }
  
  /**
   * 设置状态
   */
  _setState(state) {
    this.state = state;
    
    if (this.onStateChange) {
      const stateNames = ['空闲', '进入Bootloader', '等待设备请求', '传输中', '校验中', '成功', '失败'];
      this.onStateChange({
        state: state,
        stateName: stateNames[state] || '未知'
      });
    }
  }
  
  /**
   * 启动超时计时器
   */
  _startTimeout() {
    this._clearTimeout();
    this.timeoutTimer = setTimeout(() => {
      this._handleError('操作超时');
    }, this.timeout);
  }
  
  /**
   * 清除超时计时器
   */
  _clearTimeout() {
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }
  
  /**
   * 注册消息处理器
   */
  _registerMessageHandler() {
    this._messageHandler = (msg) => this._handleMessage(msg);
    
    // 保存原有的消息回调
    this._originalCallback = this.bleManager.onCFDLinkMessageCallback;
    
    // 设置新的消息回调
    this.bleManager.onCFDLinkMessage((msg) => {
      if (this._originalCallback) {
        this._originalCallback(msg);
      }
      this._messageHandler(msg);
    });
  }
  
  /**
   * 注销消息处理器
   */
  _unregisterMessageHandler() {
    if (this._originalCallback) {
      this.bleManager.onCFDLinkMessage(this._originalCallback);
      this._originalCallback = null;
    }
    this._messageHandler = null;
  }
}

export {
  DFUManager,
  DFU_STATE,
  FILE_REQUEST_TYPE,
  SLICE_ALIGN
};

export default DFUManager;
