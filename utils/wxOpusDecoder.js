/**
 * 微信小程序 Opus 解码器
 * 使用 WXWebAssembly 加载 @diffusionstudio/libopus-wasm
 * 
 * 基础库要求: v2.13.0+
 */

// Opus 配置
const OPUS_CONFIG = {
  sampleRate: 16000,
  channels: 1,
  frameSize: 960  // 最大帧大小 (60ms @ 16kHz)
};

// WASM 模块状态
let wasmModule = null;
let wasmReady = false;
let loadPromise = null;

/**
 * 加载 WASM 模块
 */
async function loadWasm() {
  if (wasmModule && wasmReady) {
    return wasmModule;
  }
  
  if (loadPromise) {
    return loadPromise;
  }
  
  loadPromise = new Promise(async (resolve, reject) => {
    try {
      console.log('[WXOpusDecoder] 开始加载 WASM...');
      
      // 检查 WXWebAssembly 是否可用
      if (typeof WXWebAssembly === 'undefined') {
        throw new Error('WXWebAssembly 不可用，请确保基础库版本 >= 2.13.0');
      }
      
      const wasmPath = '/static/opus.wasm';
      console.log('[WXOpusDecoder] 加载路径:', wasmPath);
      
      // 内存和堆视图 - 会在 WASM 加载后更新
      let memory = null;
      let HEAPU8 = null;
      let HEAPU32 = null;
      
      // 根据 opus.js 中的 imports 结构
      // var ia = { d, e, c, f, b, a }
      // var c = { a: ia }
      const imports = {
        a: {
          // d: abort
          d: () => {
            console.error('[WXOpusDecoder] WASM abort');
            throw new Error('WASM aborted');
          },
          // e: emscripten_memcpy_big (copyWithin)
          e: (dest, src, num) => {
            HEAPU8.copyWithin(dest, src, src + num);
          },
          // c: emscripten_resize_heap
          c: (requestedSize) => {
            return false; // 不支持动态增长
          },
          // f: fd_seek
          f: () => 52, // ERRNO_CODES.ESPIPE
          // b: fd_close
          b: () => 70, // ERRNO_CODES.ENOENT (或者返回0)
          // a: fd_write
          a: (fd, iov, iovcnt, pnum) => {
            // 简单实现 fd_write
            let num = 0;
            for (let i = 0; i < iovcnt; i++) {
              const ptr = HEAPU32[(iov >> 2) + i * 2];
              const len = HEAPU32[(iov >> 2) + i * 2 + 1];
              num += len;
            }
            HEAPU32[pnum >> 2] = num;
            return 0;
          }
        }
      };
      
      const result = await WXWebAssembly.instantiate(wasmPath, imports);
      
      // 获取导出的内存
      memory = result.instance.exports.g; // 根据 opus.js: z=U.g
      
      if (!memory) {
        throw new Error('WASM 未导出内存');
      }
      
      // 创建堆视图
      HEAPU8 = new Uint8Array(memory.buffer);
      HEAPU32 = new Uint32Array(memory.buffer);
      
      wasmModule = {
        instance: result.instance,
        exports: result.instance.exports,
        memory: memory,
        HEAPU8: HEAPU8,
        HEAP16: new Int16Array(memory.buffer),
        HEAP32: new Int32Array(memory.buffer),
        HEAPU32: HEAPU32
      };
      
      // 调用初始化函数 (如果有)
      if (result.instance.exports.h) {
        result.instance.exports.h(); // __wasm_call_ctors
      }
      
      wasmReady = true;
      console.log('[WXOpusDecoder] WASM 加载成功');
      console.log('[WXOpusDecoder] exports:', Object.keys(wasmModule.exports).join(', '));
      
      resolve(wasmModule);
      
    } catch (e) {
      console.error('[WXOpusDecoder] WASM 加载失败:', e);
      loadPromise = null;
      reject(e);
    }
  });
  
  return loadPromise;
}

/**
 * 更新内存视图
 */
function updateMemoryViews() {
  if (wasmModule && wasmModule.memory) {
    const buffer = wasmModule.memory.buffer;
    wasmModule.HEAPU8 = new Uint8Array(buffer);
    wasmModule.HEAP16 = new Int16Array(buffer);
    wasmModule.HEAP32 = new Int32Array(buffer);
    wasmModule.HEAPU32 = new Uint32Array(buffer);
  }
}

/**
 * Opus 解码器类
 */
class WXOpusDecoder {
  constructor(sampleRate = 16000, channels = 1) {
    this.sampleRate = sampleRate;
    this.channels = channels;
    this.decoder = null;
    this.isReady = false;
    // Opus 最大帧大小: 120ms @ sampleRate
    // 16000Hz * 0.12s = 1920 样本
    // 48000Hz * 0.12s = 5760 样本
    this.maxFrameSize = Math.ceil(sampleRate * 0.12); // 最大 120ms
    this.frameSize = Math.ceil(sampleRate * 0.02);    // 默认 20ms 帧
    
    console.log(`[WXOpusDecoder] frameSize=${this.frameSize}, maxFrameSize=${this.maxFrameSize}`);
    
    // 内存指针
    this.inputPtr = null;
    this.outputPtr = null;
    this.errorPtr = null;
  }
  
  /**
   * 初始化解码器
   */
  async init() {
    try {
      console.log('[WXOpusDecoder] 初始化解码器...');
      console.log(`[WXOpusDecoder] 参数: ${this.sampleRate}Hz, ${this.channels}ch`);
      
      // 加载 WASM
      const module = await loadWasm();
      const exports = module.exports;
      
      console.log('[WXOpusDecoder] 可用的导出:', Object.keys(exports).join(', '));
      
      // 根据 opus.js 中的映射:
      // b._opus_decoder_create = U.i
      // b._opus_decode = U.j
      // b._opus_decoder_destroy = U.k
      // b._malloc = U.o
      // b._free = U.p
      
      // 尝试多种可能的函数名
      const malloc = exports.o || exports._malloc || exports.malloc;
      const free = exports.p || exports._free || exports.free;
      const opus_decoder_create = exports.i || exports._opus_decoder_create || exports.opus_decoder_create;
      const opus_decode = exports.j || exports._opus_decode || exports.opus_decode;
      const opus_decoder_destroy = exports.k || exports._opus_decoder_destroy || exports.opus_decoder_destroy;
      
      if (!opus_decoder_create || !opus_decode || !malloc) {
        console.error('[WXOpusDecoder] 缺少必要的导出函数');
        throw new Error('WASM 模块不兼容');
      }
      
      console.log('[WXOpusDecoder] 找到所需函数');
      
      // 分配错误指针
      this.errorPtr = malloc(4);
      module.HEAP32[this.errorPtr >> 2] = 0;
      
      // 创建解码器
      // opus_decoder_create(sampleRate, channels, &error)
      this.decoder = opus_decoder_create(this.sampleRate, this.channels, this.errorPtr);
      
      const error = module.HEAP32[this.errorPtr >> 2];
      console.log('[WXOpusDecoder] 创建解码器结果:', this.decoder, '错误码:', error);
      
      if (error !== 0 || !this.decoder) {
        throw new Error(`创建解码器失败, 错误码: ${error}`);
      }
      
      // 分配输入输出缓冲区
      this.inputPtr = malloc(4000); // 输入缓冲区
      this.outputPtr = malloc(this.maxFrameSize * this.channels * 2); // 输出缓冲区 (Int16)
      
      console.log('[WXOpusDecoder] 缓冲区分配:', this.inputPtr, this.outputPtr);
      
      // 保存函数引用
      this._malloc = malloc;
      this._free = free;
      this._opus_decode = opus_decode;
      this._opus_decoder_destroy = opus_decoder_destroy;
      this._module = module;
      
      this.isReady = true;
      console.log('[WXOpusDecoder] 解码器初始化成功');
      return true;
      
    } catch (e) {
      console.error('[WXOpusDecoder] 初始化失败:', e);
      this.isReady = false;
      return false;
    }
  }
  
  /**
   * 解码 Opus 数据
   * @param {Uint8Array} opusData - Opus 编码数据
   * @returns {Int16Array|null} - PCM 数据
   */
  decode(opusData) {
    if (!this.isReady || !this.decoder) {
      return null;
    }
    
    try {
      const module = this._module;
      updateMemoryViews();
      
      // 复制输入数据到 WASM 内存
      module.HEAPU8.set(opusData, this.inputPtr);
      
      // 解码
      // opus_decode(decoder, data, len, output, frame_size, decode_fec)
      // frame_size 是输出缓冲区的最大样本数，使用 maxFrameSize
      const samples = this._opus_decode(
        this.decoder,
        this.inputPtr,
        opusData.length,
        this.outputPtr,
        this.maxFrameSize,
        0  // no FEC
      );
      
      if (samples < 0) {
        console.warn('[WXOpusDecoder] 解码错误:', samples);
        return null;
      }
      
      if (samples === 0) {
        return null;
      }
      
      // 复制输出数据
      const pcm = new Int16Array(samples * this.channels);
      const outputView = new Int16Array(module.HEAP16.buffer, this.outputPtr, samples * this.channels);
      pcm.set(outputView);
      
      return pcm;
      
    } catch (e) {
      console.error('[WXOpusDecoder] 解码失败:', e);
      return null;
    }
  }
  
  /**
   * 批量解码
   * @param {Array<Uint8Array>} frames - Opus 帧数组
   * @returns {Int16Array} - 合并的 PCM 数据
   */
  decodeFrames(frames) {
    if (!this.isReady) {
      console.warn('[WXOpusDecoder] 解码器未就绪');
      return new Int16Array(0);
    }
    
    const pcmChunks = [];
    let totalLength = 0;
    let successCount = 0;
    let errorCount = 0;
    let firstSuccess = null;
    let firstFail = null;
    
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const pcm = this.decode(frame);
      if (pcm && pcm.length > 0) {
        pcmChunks.push(pcm);
        totalLength += pcm.length;
        successCount++;
        
        // 记录第一个成功帧
        if (!firstSuccess) {
          firstSuccess = {
            index: i,
            frameLen: frame.length,
            samples: pcm.length,
            data: Array.from(frame.slice(0, 10)).map(b => b.toString(16).padStart(2, '0')).join(' ')
          };
        }
      } else {
        errorCount++;
        
        // 记录第一个失败帧
        if (!firstFail) {
          firstFail = {
            index: i,
            frameLen: frame.length,
            data: Array.from(frame.slice(0, 10)).map(b => b.toString(16).padStart(2, '0')).join(' ')
          };
        }
      }
    }
    
    console.log(`[WXOpusDecoder] 解码完成: ${successCount}/${frames.length} 帧成功, ${errorCount} 失败, ${totalLength} 样本`);
    if (firstSuccess) {
      console.log(`[WXOpusDecoder] 首个成功帧 #${firstSuccess.index}: ${firstSuccess.frameLen}字节 -> ${firstSuccess.samples}样本, 数据: ${firstSuccess.data}...`);
    }
    if (firstFail) {
      console.log(`[WXOpusDecoder] 首个失败帧 #${firstFail.index}: ${firstFail.frameLen}字节, 数据: ${firstFail.data}...`);
    }
    
    // 合并所有 PCM
    const result = new Int16Array(totalLength);
    let offset = 0;
    for (const chunk of pcmChunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    
    // 打印 PCM 数据预览
    if (result.length > 0) {
      console.log(`[WXOpusDecoder] PCM 预览: 前10样本: ${Array.from(result.slice(0, 10)).join(', ')}`);
    }
    
    return result;
  }
  
  /**
   * 释放资源
   */
  destroy() {
    if (this._opus_decoder_destroy && this.decoder) {
      try {
        this._opus_decoder_destroy(this.decoder);
      } catch (e) {}
    }
    
    if (this._free) {
      try {
        if (this.inputPtr) this._free(this.inputPtr);
        if (this.outputPtr) this._free(this.outputPtr);
        if (this.errorPtr) this._free(this.errorPtr);
      } catch (e) {}
    }
    
    this.decoder = null;
    this.inputPtr = null;
    this.outputPtr = null;
    this.errorPtr = null;
    this.isReady = false;
    
    console.log('[WXOpusDecoder] 解码器已释放');
  }
}

/**
 * Opus 帧解析器
 * 从原始数据中提取 Opus 帧
 * 
 * 数据格式 (来自 BLE 0x8008 协议):
 * - BLE 层已去掉: 70 [len_lo] [len_hi]
 * - 每个 BLE payload 160 字节，包含 4 个帧，每帧 40 字节
 * 
 * 帧格式 (40 字节固定长度):
 * - 情况1: 4B 41 [index] [opus_data...] [00 padding...]  (KA 标记)
 * - 情况2: 4B [index] [opus_data...] [00 padding...]     (K 标记，index <= 0x1F)
 * - 情况3: [opus_data...] [00 padding...]                (无标记，直接是 Opus 数据)
 * 
 * Opus 数据以 TOC 字节开头 (通常 0x80-0xFF 范围)
 */
class OpusFrameParser {
  constructor() {
    this.buffer = new Uint8Array(0);
    this.FRAME_SIZE = 40; // 固定帧大小
  }
  
  append(data) {
    const newBuffer = new Uint8Array(this.buffer.length + data.length);
    newBuffer.set(this.buffer);
    newBuffer.set(data, this.buffer.length);
    this.buffer = newBuffer;
  }
  
  /**
   * 解析单个 40 字节帧
   * 
   * 70 a0 00 后面的 160 字节全部都是有效的 Opus 数据
   * 每 40 字节就是一个完整的 Opus 帧，不需要跳过任何字节
   */
  parseFrame(frameBuffer) {
    if (frameBuffer.length < 3) {
      return null;
    }
    
    // 直接返回完整的 40 字节数据，不做任何处理
    return frameBuffer;
  }
  
  /**
   * 提取 Opus 帧
   */
  extractFrames() {
    const frames = [];
    
    console.log(`[OpusFrameParser] buffer 总长度: ${this.buffer.length}`);
    console.log(`[OpusFrameParser] buffer 开头 50字节: ${Array.from(this.buffer.slice(0, 50)).map(b => b.toString(16).padStart(2, '0')).join(' ')}`);
    
    // 使用固定 40 字节帧大小来分割
    const frameCount = Math.floor(this.buffer.length / this.FRAME_SIZE);
    console.log(`[OpusFrameParser] 按 ${this.FRAME_SIZE} 字节分割，共 ${frameCount} 帧`);
    
    for (let i = 0; i < frameCount; i++) {
      const start = i * this.FRAME_SIZE;
      const frameBuffer = this.buffer.slice(start, start + this.FRAME_SIZE);
      
      const opusData = this.parseFrame(frameBuffer);
      
      if (opusData && opusData.length >= 3) {
        frames.push(opusData);
      }
    }
    
    // 处理剩余数据 (不足 40 字节的部分)
    const remainder = this.buffer.length % this.FRAME_SIZE;
    if (remainder > 10) {
      console.log(`[OpusFrameParser] 剩余 ${remainder} 字节未处理`);
    }
    
    this.buffer = new Uint8Array(0);
    
    console.log(`[OpusFrameParser] 提取了 ${frames.length} 个有效帧`);
    if (frames.length > 0) {
      // 显示前 5 帧的信息
      for (let i = 0; i < Math.min(5, frames.length); i++) {
        const f = frames[i];
        const tocByte = f[0];
        console.log(`[OpusFrameParser] 帧 #${i}: ${f.length}字节, TOC=0x${tocByte.toString(16).padStart(2, '0')}, 数据: ${Array.from(f.slice(0, 8)).map(b => b.toString(16).padStart(2, '0')).join(' ')}...`);
      }
    }
    
    return frames;
  }
  
  clear() {
    this.buffer = new Uint8Array(0);
  }
}

/**
 * PCM 转 WAV
 */
function pcmToWav(pcmData, sampleRate = 16000, channels = 1) {
  const bytesPerSample = 2;
  const dataLength = pcmData.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  
  // RIFF header
  view.setUint32(0, 0x46464952, true); // "RIFF"
  view.setUint32(4, 36 + dataLength, true);
  view.setUint32(8, 0x45564157, true); // "WAVE"
  
  // fmt chunk
  view.setUint32(12, 0x20746D66, true); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  
  // data chunk
  view.setUint32(36, 0x61746164, true); // "data"
  view.setUint32(40, dataLength, true);
  
  // PCM data
  const int16View = new Int16Array(buffer, 44);
  int16View.set(pcmData);
  
  return buffer;
}

/**
 * 检查 WXWebAssembly 是否可用
 */
function isWXWebAssemblySupported() {
  return typeof WXWebAssembly !== 'undefined';
}

// 导出
export {
  WXOpusDecoder,
  OpusFrameParser,
  pcmToWav,
  loadWasm,
  isWXWebAssemblySupported,
  OPUS_CONFIG
};

export default WXOpusDecoder;
