<template>
  <view class="container">
    <!-- 标题 -->
    <view class="header">
      <text class="title">CFDLink BLE 测试</text>
      <text class="version">v1.0.0</text>
    </view>
    
    <!-- 蓝牙状态 -->
    <view class="status-bar">
      <view class="status-item">
        <text class="status-label">蓝牙适配器:</text>
        <text :class="['status-value', bleManager.isBluetoothAdapterReady ? 'status-on' : 'status-off']">
          {{ bleManager.isBluetoothAdapterReady ? '已开启' : '未开启' }}
        </text>
      </view>
      <view class="status-item">
        <text class="status-label">连接状态:</text>
        <text :class="['status-value', bleManager.connectedDeviceId ? 'status-on' : 'status-off']">
          {{ bleManager.connectedDeviceId ? '已连接' : '未连接' }}
        </text>
      </view>
    </view>
    
    <!-- 操作按钮组 -->
    <view class="button-group">
      <button 
        class="btn btn-primary" 
        @click="initBluetoothAdapter" 
        :disabled="bleManager.isBluetoothAdapterReady">
        {{ bleManager.isBluetoothAdapterReady ? '蓝牙已就绪' : '初始化蓝牙' }}
      </button>
      
      <view class="btn-row">
        <button 
          class="btn btn-secondary" 
          @click="startScan" 
          :disabled="!bleManager.isBluetoothAdapterReady || isScanning">
          {{ isScanning ? '扫描中...' : '扫描设备' }}
        </button>
        <button 
          class="btn btn-secondary" 
          @click="stopScan" 
          :disabled="!isScanning">
          停止扫描
        </button>
      </view>
    </view>
    
    <!-- 设备列表 -->
    <view class="section">
      <view class="section-header">
        <text class="section-title">发现的设备 ({{ bleManager.devices.length }})</text>
        <text class="section-action" @click="clearDevices">清空</text>
      </view>
      <scroll-view scroll-y class="device-list">
        <view v-if="bleManager.devices.length === 0" class="empty-tip">
          <text>{{ isScanning ? '正在搜索设备...' : '暂无设备，请点击扫描' }}</text>
        </view>
        <view 
          v-for="device in sortedDevices" 
          :key="device.deviceId" 
          class="device-item"
          :class="{ 'device-connected': bleManager.connectedDeviceId === device.deviceId }"
          @click="onDeviceClick(device)">
          <view class="device-info">
            <text class="device-name">{{ device.name || device.localName || '未知设备' }}</text>
            <text class="device-id">{{ device.deviceId }}</text>
          </view>
          <view class="device-meta">
            <text class="device-rssi">{{ device.RSSI || '--' }} dBm</text>
            <text v-if="bleManager.connectedDeviceId === device.deviceId" class="connected-badge">已连接</text>
          </view>
        </view>
      </scroll-view>
    </view>
    
    <!-- CFDLink设备列表 -->
    <view class="section" v-if="cfdlinkDevices.length > 0">
      <view class="section-header">
        <text class="section-title">CFDLink 设备 ({{ cfdlinkDevices.length }})</text>
      </view>
      <scroll-view scroll-y class="device-list cfdlink-list">
        <view 
          v-for="device in cfdlinkDevices" 
          :key="device.key" 
          class="cfdlink-item"
          @click="selectCFDLinkDevice(device)">
          <view class="cfdlink-info">
            <text class="cfdlink-id">ID: {{ device.id.vid }}-{{ device.id.pid }}-{{ device.id.chid }}</text>
            <text class="cfdlink-version">版本: {{ device.mVersion }}.{{ device.sVersion }}</text>
          </view>
          <view class="cfdlink-meta">
            <text class="cfdlink-state">状态: {{ device.state }}</text>
            <text class="cfdlink-runtime">运行: {{ formatRuntime(device.runTime) }}</text>
          </view>
        </view>
      </scroll-view>
    </view>
    
    <!-- 操作面板 -->
    <view class="section" v-if="bleManager.connectedDeviceId">
      <view class="section-header">
        <text class="section-title">操作面板</text>
      </view>
      
      <!-- 目标设备ID设置 -->
      <view class="input-group">
        <text class="input-label">目标设备ID (VID-PID-CHID):</text>
        <view class="input-row">
          <input v-model="targetVid" placeholder="VID" class="input-small" type="number" />
          <text class="input-separator">-</text>
          <input v-model="targetPid" placeholder="PID" class="input-small" type="number" />
          <text class="input-separator">-</text>
          <input v-model="targetChid" placeholder="CHID" class="input-small" type="number" />
        </view>
      </view>
      
      <!-- 功能按钮 -->
      <view class="action-grid">
        <button class="btn btn-action" @click="getDeviceName">获取设备名</button>
        <button class="btn btn-action" @click="getDeviceVersion">获取版本</button>
        <button class="btn btn-action" @click="getDeviceSN">获取SN</button>
        <button class="btn btn-action" @click="getDeviceInfo">获取设备信息</button>
        <button class="btn btn-action" @click="getDeviceAlias">获取别名</button>
        <button class="btn btn-action" @click="syncTime">同步时间</button>
        <button class="btn btn-action" @click="getSAttributeAll">获取全部属性</button>
        <button class="btn btn-action" @click="subscribeSAttribute">订阅属性</button>
        <button class="btn btn-action" @click="unsubscribeSAttribute">取消订阅</button>
        <button class="btn btn-action" @click="getLanguageList">获取语言列表</button>
        <button class="btn btn-action btn-battery" @click="getBatteryLevel">🔋 获取电量</button>
      </view>
      
      <!-- 设备别名设置 -->
      <view class="input-group">
        <text class="input-label">设置设备别名:</text>
        <view class="input-row">
          <input v-model="deviceAlias" placeholder="输入新别名" class="input-medium" />
          <button class="btn btn-small" @click="setDeviceAlias">设置</button>
        </view>
      </view>
      
      <!-- 文件列表 -->
      <view class="input-group">
        <text class="input-label">获取文件列表:</text>
        <view class="input-row">
          <input v-model="fileListDir" placeholder="目录路径，如 /" class="input-medium" />
          <button class="btn btn-small" @click="getFileList">获取</button>
        </view>
      </view>
      
      <!-- 简洁属性操作 -->
      <view class="input-group">
        <text class="input-label">简洁属性操作:</text>
        <view class="input-row">
          <input v-model="sattributeId" placeholder="属性ID" class="input-small" type="number" />
          <input v-model="sattributeValue" placeholder="值(Hex)" class="input-medium" />
        </view>
        <view class="btn-row">
          <button class="btn btn-small" @click="getSAttribute">读取</button>
          <button class="btn btn-small" @click="setSAttribute">设置</button>
        </view>
      </view>
      
      <!-- 透传数据 -->
      <view class="input-group">
        <text class="input-label">透传数据 (Hex):</text>
        <input v-model="anythingData" placeholder="例如: 01 02 03 04" class="input-full" />
        <button class="btn btn-action" @click="sendAnything">发送透传</button>
      </view>
      
      <!-- 自定义消息 -->
      <view class="input-group">
        <text class="input-label">自定义消息 (Hex):</text>
        <input v-model="customHexData" placeholder="完整的Hex数据包" class="input-full" />
        <button class="btn btn-action" @click="sendCustomHex">发送自定义</button>
      </view>
      
      <!-- 固件升级 -->
      <view class="input-group">
        <text class="input-label">固件升级:</text>
        <view class="btn-row">
          <button class="btn btn-action btn-download" @click="downloadFirmwareFromServer" :disabled="isDownloadingFirmware">
            {{ isDownloadingFirmware ? '下载中...' : '📥 下载固件' }}
          </button>
          <button class="btn btn-action" @click="selectDFUFile" :disabled="dfuState > 0 && dfuState < 6">
            {{ dfuFileName ? '重新选择' : '📁 选择固件' }}
          </button>
        </view>
        <view class="btn-row">
          <button class="btn btn-action btn-upgrade" @click="startDFUUpgrade" :disabled="!dfuFileData || (dfuState > 0 && dfuState < 6)">
            {{ dfuState > 0 && dfuState < 6 ? '升级中...' : '🚀 开始升级' }}
          </button>
          <button class="btn btn-small" @click="cancelDFUUpgrade" :disabled="dfuState === 0 || dfuState >= 6">取消</button>
        </view>
        <!-- 下载进度 -->
        <view v-if="isDownloadingFirmware" class="download-progress">
          <text class="download-status">正在从服务器下载固件...</text>
          <progress :percent="downloadProgress" stroke-width="6" activeColor="#4CAF50" backgroundColor="#0f3460" />
          <text class="download-percent">{{ downloadProgress }}%</text>
        </view>
        <view v-if="dfuFileName" class="dfu-info">
          <text class="dfu-filename">{{ dfuFileName }}</text>
          <text class="dfu-filesize">{{ formatFileSize(dfuFileSize) }}</text>
        </view>
        <text class="dfu-tip">提示: 点击"下载固件"从服务器获取最新固件，或点击"选择固件"从微信聊天记录选取</text>
        <view v-if="dfuState > 0 && dfuState < 6" class="dfu-progress">
          <text class="dfu-status">{{ dfuStatusText }}</text>
          <progress :percent="dfuProgress" stroke-width="6" activeColor="#00d9ff" backgroundColor="#0f3460" />
          <text class="dfu-percent">{{ dfuProgress }}%</text>
        </view>
        <view v-if="dfuState === 6" class="dfu-success">
          <text>✓ 升级成功!</text>
        </view>
        <view v-if="dfuState === 7" class="dfu-error">
          <text>✗ 升级失败: {{ dfuErrorMsg }}</text>
        </view>
      </view>
      
      <!-- 录音文件传输 (私有协议 0x8007) -->
      <view class="input-group recording-section">
        <text class="input-label">🎙️ 录音文件传输:</text>
        
        <!-- 发送模式切换 -->
        <view class="mode-switch">
          <text class="mode-label">发送模式:</text>
          <view class="mode-options">
            <text :class="['mode-option', !directSendMode ? 'mode-active' : '']" 
                  @click="directSendMode = false">CFDLink封装</text>
            <text :class="['mode-option', directSendMode ? 'mode-active' : '']" 
                  @click="directSendMode = true">直接发送</text>
          </view>
        </view>
        
        <!-- 获取文件列表 -->
        <view class="btn-row">
          <button class="btn btn-action" @click="getRecordingFileList" 
                  :disabled="recordingTransferState === 3">
            {{ recordingTransferState === 1 ? '获取中...' : '获取录音列表' }}
          </button>
          <button class="btn btn-small" @click="cancelDownload" 
                  :disabled="recordingTransferState !== 3">
            取消下载
          </button>
        </view>
        
        <!-- 录音文件列表 -->
        <view v-if="recordingFiles.length > 0" class="recording-list">
          <text class="list-title">📂 设备录音文件 ({{ recordingFiles.length }})</text>
          <scroll-view scroll-y class="recording-scroll">
            <view v-for="(file, index) in recordingFiles" :key="file.timestamp"
                  class="recording-item"
                  :class="{ 'recording-selected': selectedRecordingFile && selectedRecordingFile.timestamp === file.timestamp }"
                  @click="selectRecordingFile(file)">
              <view class="recording-info">
                <text class="recording-name">🎵 {{ file.displayName }}</text>
                <text class="recording-time">{{ file.fileName }}</text>
              </view>
              <view class="recording-actions">
                <text v-if="selectedRecordingFile && selectedRecordingFile.timestamp === file.timestamp" 
                      class="selected-badge">✓</text>
              </view>
            </view>
          </scroll-view>
        </view>
        
        <!-- 选中文件操作 -->
        <view v-if="selectedRecordingFile" class="selected-file-info">
          <text class="selected-title">已选择: {{ selectedRecordingFile.fileName }}</text>
          <view class="btn-row">
            <button class="btn btn-small" @click="getSelectedFileInfo"
                    :disabled="recordingTransferState === 3">
              获取信息
            </button>
            <button class="btn btn-small btn-download" @click="startDownloadFile"
                    :disabled="recordingTransferState === 3">
              {{ recordingTransferState === 3 ? '下载中...' : '开始下载' }}
            </button>
          </view>
        </view>
        
        <!-- 文件信息 -->
        <view v-if="recordingFileInfo" class="file-info-panel">
          <text class="info-title">📋 文件信息</text>
          <view class="info-row">
            <text class="info-label">大小:</text>
            <text class="info-value">{{ (recordingFileInfo.fileSize / 1024).toFixed(2) }} KB</text>
          </view>
          <view class="info-row">
            <text class="info-label">总包数:</text>
            <text class="info-value">{{ recordingFileInfo.totalPackets }}</text>
          </view>
          <view class="info-row">
            <text class="info-label">MD5:</text>
            <text class="info-value info-md5">{{ recordingFileInfo.md5 }}</text>
          </view>
        </view>
        
        <!-- 传输进度 -->
        <view v-if="recordingTransferState === 3" class="transfer-progress">
          <text class="progress-status">{{ recordingTransferStatus }}</text>
          <progress :percent="recordingTransferProgress" stroke-width="8" 
                    activeColor="#00ff88" backgroundColor="#0f3460" />
          <text class="progress-percent">{{ recordingTransferProgress }}%</text>
          <view class="btn-row" style="margin-top: 10rpx;">
            <button class="btn btn-small" @click="manualCompleteTransfer">手动完成</button>
            <button class="btn btn-small" @click="cancelDownload">取消</button>
          </view>
        </view>
        
        <!-- 传输完成 -->
        <view v-if="recordingTransferState === 4" class="transfer-success">
          <text>✓ 下载完成!</text>
        </view>
        
        <!-- 传输错误 -->
        <view v-if="recordingTransferState === 5" class="transfer-error">
          <text>✗ {{ recordingTransferError }}</text>
        </view>
        
        <!-- 已下载文件列表 -->
        <view v-if="downloadedFiles.length > 0" class="downloaded-list">
          <text class="list-title">💾 已下载文件 ({{ downloadedFiles.length }})</text>
          <scroll-view scroll-y class="downloaded-scroll">
            <view v-for="(file, index) in downloadedFiles" :key="index" class="downloaded-item">
              <view class="downloaded-info">
                <text class="downloaded-name">{{ file.fileName }}</text>
                <text class="downloaded-size">{{ (file.fileSize / 1024).toFixed(2) }} KB</text>
              </view>
              <view class="downloaded-actions">
                <text class="action-btn" @click="playRecordingFile(file)">▶️</text>
                <text class="action-btn" @click="shareRecordingFile(file)">📤</text>
                <text class="action-btn action-delete" @click="deleteDownloadedFile(index)">🗑️</text>
              </view>
            </view>
          </scroll-view>
        </view>
      </view>
      
      <!-- 实时音频流 (私有协议 0x8008) -->
      <view class="input-group audio-stream-section">
        <text class="input-label">🎤 实时音频流:</text>
        
        <view class="btn-row">
          <button class="btn btn-action btn-audio-start" 
                  @click="startAudioStream" 
                  :disabled="audioStreamActive">
            {{ audioStreamActive ? '音频流已开启' : '开启音频流' }}
          </button>
          <button class="btn btn-small btn-audio-stop" 
                  @click="stopAudioStream" 
                  :disabled="!audioStreamActive">
            停止
          </button>
        </view>
        
        <!-- 音频流状态 -->
        <view v-if="audioStreamActive" class="audio-stream-status">
          <view class="stream-indicator">
            <text class="stream-dot"></text>
            <text class="stream-text">正在接收音频流...</text>
          </view>
          <view class="stream-stats">
            <text class="stat-item">缓冲区: {{ audioStreamBufferCount }} 包</text>
            <text class="stat-item">已接收: {{ formatFileSize(audioStreamTotalBytes) }}</text>
          </view>
        </view>
        
        <!-- 音频流操作 -->
        <view v-if="audioStreamTotalBytes > 0" class="audio-stream-result">
          <text class="result-title">{{ audioStreamActive ? '🔴 正在接收...' : '✅ 音频数据已接收' }}</text>
          <text class="result-info">大小: {{ formatFileSize(audioStreamTotalBytes) }} | {{ audioStreamBufferCount }} 包</text>
          <view class="btn-row">
            <button class="btn btn-small btn-decode" @click="decodeAndPlayAudio" 
                    :disabled="audioStreamActive || isDecodingAudio || !wxwasmSupported">
              {{ isDecodingAudio ? '⏳ 解码中...' : '🔊 解码播放' }}
            </button>
            <button class="btn btn-small btn-save" @click="saveAndShareAudio" :disabled="audioStreamActive">💾 保存</button>
            <button class="btn btn-small" @click="clearAudioStream" :disabled="audioStreamActive">🗑️</button>
          </view>
          <view class="btn-row">
            <button class="btn btn-small" @click="analyzeAudioData" :disabled="audioStreamActive">🔍 分析数据</button>
          </view>
          <view v-if="!wxwasmSupported" class="audio-tip-box">
            <text class="audio-tip">⚠️ WXWebAssembly 不可用</text>
            <text class="audio-tip">需要基础库 >= 2.13.0</text>
          </view>
          <view v-if="audioAnalysisResult" class="audio-analysis">
            <text class="analysis-text">{{ audioAnalysisResult }}</text>
          </view>
        </view>
        
        <!-- 分析结果 -->
        <view v-if="audioAnalysisResult" class="decode-status">
          <text class="decode-text">{{ audioAnalysisResult }}</text>
        </view>
      </view>
      
      <!-- 断开连接 -->
      <button class="btn btn-danger" @click="disconnectDevice">断开连接</button>
    </view>
    
    <!-- 日志区域 -->
    <view class="section">
      <view class="section-header">
        <text class="section-title">通信日志</text>
        <text class="section-action" @click="clearLogs">清空</text>
      </view>
      <scroll-view scroll-y class="log-area" :scroll-into-view="scrollToLog">
        <view v-for="(log, index) in logs" :key="index" :id="'log-' + index" class="log-item" :class="'log-' + log.type">
          <text class="log-time">{{ log.time }}</text>
          <text class="log-content">{{ log.content }}</text>
        </view>
        <view v-if="logs.length === 0" class="empty-tip">
          <text>暂无日志</text>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script>
import bleManager from '../../utils/bleManager.min.js';
import { FRAME_TYPE, ACK_CODE, MSG_ID } from '../../utils/cfdlink.min.js';
import { timestampToFileName } from '../../utils/bleFileTransfer.min.js';
import { WXOpusDecoder, OpusFrameParser, pcmToWav, isWXWebAssemblySupported, OPUS_CONFIG } from '../../utils/wxOpusDecoder.min.js';
// import bleManager from '../../utils/bleManager.js';
// import { FRAME_TYPE, ACK_CODE, MSG_ID } from '../../utils/cfdlink.js';
// import { timestampToFileName } from '../../utils/bleFileTransfer.js';
// import { WXOpusDecoder, OpusFrameParser, pcmToWav, isWXWebAssemblySupported, OPUS_CONFIG } from '../../utils/wxOpusDecoder.js';

export default {
  data() {
    return {
      bleManager: bleManager,
      isScanning: false,
      logs: [],
      scrollToLog: '',
      
      // 目标设备ID
      targetVid: '1',
      targetPid: '1',
      targetChid: '0',
      
      // 简洁属性
      sattributeId: '0',
      sattributeValue: '',
      
      // 透传数据
      anythingData: '',
      
      // 自定义数据
      customHexData: '',
      
      // 设备别名
      deviceAlias: '',
      
      // 文件列表目录
      fileListDir: '/',
      
      // 固件升级
      dfuFileData: null,
      dfuFileName: '',
      dfuFileSize: 0,
      dfuState: 0,  // 0=空闲, 1-5=进行中, 6=成功, 7=失败
      dfuProgress: 0,
      dfuStatusText: '',
      dfuErrorMsg: '',
      
      // 固件下载
      isDownloadingFirmware: false,
      downloadProgress: 0,
      firmwareServerUrl: 'http://119.23.146.65:3000/new.dfu',
      
      // CFDLink设备列表
      cfdlinkDevices: [],
      
      // 刷新定时器
      refreshTimer: null,
      
      // 录音文件传输
      recordingFiles: [],           // 录音文件列表
      selectedRecordingFile: null,  // 选中的录音文件
      recordingFileInfo: null,      // 当前文件信息
      recordingTransferState: 0,    // 0=空闲, 1=获取列表, 2=获取信息, 3=传输中, 4=完成, 5=错误
      recordingTransferProgress: 0, // 传输进度
      recordingTransferStatus: '',  // 状态文字
      recordingTransferError: '',   // 错误信息
      downloadedFiles: [],          // 已下载的文件
      directSendMode: false,        // 直接发送模式（不包装CFDLink帧）
      
      // 实时音频流
      audioStreamActive: false,     // 音频流是否活跃
      audioStreamBufferCount: 0,    // 缓冲区包数
      audioStreamTotalBytes: 0,     // 总接收字节数
      audioAnalysisResult: '',      // 分析结果
      isDecodingAudio: false,       // 是否正在解码
      wxwasmSupported: false        // WXWebAssembly 是否支持
    };
  },
  
  computed: {
    sortedDevices() {
      return [...this.bleManager.devices].sort((a, b) => (b.RSSI || -100) - (a.RSSI || -100));
    },
    
    targetId() {
      return {
        vid: parseInt(this.targetVid) || 0,
        pid: parseInt(this.targetPid) || 0,
        chid: parseInt(this.targetChid) || 0
      };
    }
  },
  
  onLoad() {
    this.setupCallbacks();
    this.startRefreshTimer();
    // 检查 WXWebAssembly 支持
    this.wxwasmSupported = isWXWebAssemblySupported();
    console.log('[Index] WXWebAssembly 支持:', this.wxwasmSupported);
  },
  
  onUnload() {
    this.stopRefreshTimer();
    this.bleManager.stopHeartbeat();
  },
  
  methods: {
    // 设置回调
    setupCallbacks() {
      // 原始数据回调 - 过滤心跳数据，避免刷屏
      this.bleManager.onDataReceived((value) => {
        const data = new Uint8Array(value);
        // 检查是否是心跳消息 (MSID在偏移14-15位置，心跳MSID=0x0000)
        const isHeartbeat = data.length >= 16 && data[0] === 0x55 && data[14] === 0x00 && data[15] === 0x00;
        if (!isHeartbeat) {
          const hex = this.bufferToHex(data);
          this.addLog('recv', `原始数据: ${hex}`);
        }
      });
      
      // CFDLink消息回调
      this.bleManager.onCFDLinkMessage((msg) => {
        this.handleCFDLinkMessage(msg);
      });
      
      // 连接状态回调
      this.bleManager.onConnectionStateChange((res) => {
        if (!res.connected) {
          this.addLog('info', '设备已断开连接');
        }
      });
      
      // 设备发现回调
      this.bleManager.onDeviceFound((device) => {
        this.addLog('info', `发现设备: ${device.name || '未知'} (${device.deviceId})`);
      });
      
      // CFDLink设备上线回调 - 自动选择第一个上线的设备
      this.bleManager.onDeviceLogin((deviceId, info) => {
        this.addLog('success', `CFDLink设备上线: ${deviceId.vid}-${deviceId.pid}-${deviceId.chid}`);
        // 自动设置为目标设备
        this.targetVid = deviceId.vid.toString();
        this.targetPid = deviceId.pid.toString();
        this.targetChid = deviceId.chid.toString();
        this.refreshCFDLinkDevices();
      });
      
      // CFDLink设备离线回调
      this.bleManager.onDeviceLogout((deviceId) => {
        this.addLog('warn', `CFDLink设备离线: ${deviceId.vid}-${deviceId.pid}-${deviceId.chid}`);
        this.refreshCFDLinkDevices();
      });
      
      // 录音文件列表回调
      this.bleManager.onFileListReceived((fileList) => {
        this.recordingFiles = fileList;
        this.recordingTransferState = 0;
        this.addLog('success', `获取到 ${fileList.length} 个录音文件`);
        fileList.forEach(f => {
          this.addLog('info', `  📁 ${f.fileName}`);
        });
      });
      
      // 录音文件信息回调
      this.bleManager.onFileInfoReceived((fileInfo) => {
        this.recordingFileInfo = fileInfo;
          this.recordingTransferState = 2;
        this.addLog('success', `文件信息: ${(fileInfo.fileSize / 1024).toFixed(2)} KB, ${fileInfo.totalPackets} 包`);
      });
      
      // 录音文件传输进度回调
      this.bleManager.onFileTransferProgress((progress) => {
        this.recordingTransferProgress = progress.progress;
        this.recordingTransferStatus = `传输中: ${progress.received}/${progress.total} (${progress.progress}%)`;
      });
      
      // 录音文件传输完成回调
      this.bleManager.onFileTransferComplete((result) => {
        this.recordingTransferState = 4;
        this.recordingTransferProgress = 100;
        this.recordingTransferStatus = '传输完成';
        this.addLog('success', `✓ 文件下载完成: ${result.fileName}`);
        this.addLog('info', `  大小: ${(result.fileSize / 1024).toFixed(2)} KB`);
        this.addLog('info', `  耗时: ${result.duration} ms`);
        this.addLog('info', `  速度: ${result.speed} KB/s`);
        
        // 传输完成，重新启动心跳
        this.bleManager.startHeartbeat();
        this.addLog('info', '已重新启动心跳');
        
        // 保存文件
        this.saveRecordingFile(result);
      });
      
      // 录音文件传输错误回调
      this.bleManager.onFileTransferError((error) => {
        this.recordingTransferState = 5;
        this.recordingTransferError = error.message;
        this.addLog('error', `文件传输错误: ${error.message}`);
        
        // 传输失败，重新启动心跳
        this.bleManager.startHeartbeat();
        this.addLog('info', '已重新启动心跳');
      });
      
      // 音频流数据回调
      this.bleManager.onAudioStreamDataCallback = (data) => {
        this.audioStreamBufferCount = data.bufferSize;
        this.audioStreamTotalBytes = data.totalBytes;
      };
      
      // 音频流开始回调
      this.bleManager.onAudioStreamStartCallback = () => {
        this.audioStreamActive = true;
        this.addLog('success', '🎤 音频流已开启');
      };
      
      // 音频流停止回调
      this.bleManager.onAudioStreamStopCallback = (info) => {
        this.audioStreamActive = false;
        this.audioStreamTotalBytes = info.totalBytes;
        this.audioStreamBufferCount = info.bufferCount;
        this.addLog('success', `🎤 音频流已停止, 总接收: ${this.formatFileSize(info.totalBytes)}`);
      };
    },
    
    // 处理CFDLink消息
    handleCFDLinkMessage(msg) {
      // 心跳消息不记录日志
      if (msg.msid === MSG_ID.HEARTBEAT) {
        this.refreshCFDLinkDevices();
        return;
      }
      
      const srcId = `${msg.src.vid}-${msg.src.pid}-${msg.src.chid}`;
      const typeStr = ['REQ', 'ACK', 'DAT', 'RESI'][msg.type] || 'UNK';
      
      this.addLog('cfdlink', `[${typeStr}] MSID:0x${msg.msid.toString(16).padStart(4, '0')} From:${srcId}`);
      
      // 根据消息ID处理
      switch (msg.msid) {
        case MSG_ID.NAME:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              const len = msg.payload[1];
              const name = this.bytesToString(msg.payload.slice(2, 2 + len));
              const result = { ack, len, name };
              console.log('=== 设备名解析结果 ===', result);
              uni.showToast({ title: `设备名: ${name}`, icon: 'none', duration: 3000 });
              this.addLog('success', `设备名: ${name}`);
            } else {
              console.log('=== 设备名解析结果 ===', { ack });
              this.addLog('error', `获取设备名失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.VERSION:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              // 版本数据结构: ack(1) + vid(4) + pid(4) + smv(1) + ssv(1) + githash(4) + hmv(1) + hsv(1) + chip_numb(1)
              const view = new DataView(msg.payload.buffer, msg.payload.byteOffset);
              const result = {
                ack,
                vid: view.getUint32(1, true),
                pid: view.getUint32(5, true),
                softwareVersion: { major: msg.payload[9], minor: msg.payload[10] },
                hardwareVersion: { major: msg.payload[15], minor: msg.payload[16] },
                gitHash: view.getUint32(11, true),
                chipNumber: msg.payload[17]
              };
              console.log('=== 版本解析结果 ===', result);
              const versionStr = `VID=0x${result.vid.toString(16)} PID=0x${result.pid.toString(16)} SW:${result.softwareVersion.major}.${result.softwareVersion.minor} HW:${result.hardwareVersion.major}.${result.hardwareVersion.minor}`;
              uni.showToast({ title: versionStr, icon: 'none', duration: 3000 });
              this.addLog('success', `版本: ${versionStr} Git:${result.gitHash.toString(16)}`);
            } else {
              console.log('=== 版本解析结果 ===', { ack });
            }
          }
          break;
          
        case MSG_ID.SN:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              const sn = this.bytesToString(msg.payload.slice(1));
              const result = { ack, sn };
              console.log('=== SN解析结果 ===', result);
              uni.showToast({ title: `SN: ${sn}`, icon: 'none', duration: 3000 });
              this.addLog('success', `SN: ${sn}`);
            } else {
              console.log('=== SN解析结果 ===', { ack });
            }
          }
          break;
          
        case MSG_ID.TIME:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            const result = { ack, success: ack === ACK_CODE.SUCCESS };
            console.log('=== 时间同步解析结果 ===', result);
            if (ack === ACK_CODE.SUCCESS) {
              this.addLog('success', '时间同步成功');
            } else {
              this.addLog('error', `时间同步失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.SATTRIBUTE_GET:
        case MSG_ID.SATTRIBUTE_GET_ALL:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            console.log('=== 简洁属性响应 ===', 'MSID:', msg.msid.toString(16), 'Payload:', this.bufferToHex(msg.payload));
            const result = this.bleManager.cfdlink.sattribute.handleMessage(msg);
            console.log('=== 简洁属性解析结果 ===', result);
            if (result.ack === ACK_CODE.SUCCESS) {
              if (result.attributes) {
                console.log('=== 批量属性 ===', result.attributes.length, '项');
                result.attributes.forEach(attr => {
                  console.log(`  属性[${attr.id}]:`, this.bufferToHex(attr.data));
                  this.addLog('success', `属性[${attr.id}]: ${this.bufferToHex(attr.data)}`);
                });
                uni.showToast({ title: `共${result.attributes.length}个属性`, icon: 'none', duration: 3000 });
              } else if (result.data) {
                console.log(`=== 单个属性[${result.attId}] ===`, this.bufferToHex(result.data));
                this.addLog('success', `属性[${result.attId}]: ${this.bufferToHex(result.data)}`);
                // 属性ID=1是电量，特殊处理弹框显示
                if (result.attId === 1 && result.data.length >= 1) {
                  const battery = result.data[0];
                  uni.showToast({ title: `🔋 电量: ${battery}%`, icon: 'none', duration: 3000 });
                } else {
                  uni.showToast({ title: `属性[${result.attId}]: ${this.bufferToHex(result.data)}`, icon: 'none', duration: 3000 });
                }
              }
            } else {
              this.addLog('error', `获取属性失败: ACK=${result.ack}`);
            }
          }
          break;
          
        case MSG_ID.SATTRIBUTE_SET:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            const attId = msg.payload.length > 1 ? msg.payload[1] : null;
            const result = { ack, attId, success: ack === ACK_CODE.SUCCESS };
            console.log('=== 设置属性解析结果 ===', result);
            if (ack === ACK_CODE.SUCCESS) {
              this.addLog('success', '设置属性成功');
            } else {
              this.addLog('error', `设置属性失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.SATTRIBUTE_SUBSCRIBE:
          if (msg.type === FRAME_TYPE.ACK) {
            const ack = msg.payload[0];
            const result = { ack, type: 'ACK', success: ack === ACK_CODE.SUCCESS };
            console.log('=== 订阅属性解析结果 ===', result);
            if (ack === ACK_CODE.SUCCESS) {
              this.addLog('success', '订阅成功');
              uni.showToast({ title: '订阅成功', icon: 'success' });
            } else {
              this.addLog('error', `订阅失败: ACK=${ack}`);
            }
          } else if (msg.type === FRAME_TYPE.DAT) {
            // 订阅推送数据
            const attId = msg.payload[0];
            const len = msg.payload[1];
            const data = msg.payload.slice(2, 2 + len);
            const result = { type: 'DATA', attId, len, data: this.bufferToHex(data) };
            console.log('=== 订阅推送解析结果 ===', result);
            this.addLog('cfdlink', `属性变化[${attId}]: ${this.bufferToHex(data)}`);
          }
          break;
          
        case MSG_ID.ANYTHING:
          if (msg.payload) {
            const dataStr = this.bytesToString(msg.payload);
            const result = { 
              dataHex: this.bufferToHex(msg.payload), 
              dataString: dataStr,
              length: msg.payload.length 
            };
            console.log('=== 透传数据解析结果 ===', result);
            this.addLog('cfdlink', `透传数据: ${dataStr || this.bufferToHex(msg.payload)}`);
          }
          break;
          
        case MSG_ID.INFO:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              const result = this.bleManager.cfdlink.info.parseResponse(msg.payload);
              console.log('=== 设备信息解析成功 ===', result);
              if (result && result.items) {
                this.addLog('success', `设备信息: ${result.count}项`);
                result.items.forEach(item => {
                  this.addLog('info', `  ID:0x${item.id.toString(16)} = ${item.value}`);
                });
                uni.showToast({ title: `设备信息: ${result.count}项`, icon: 'none', duration: 3000 });
              }
            } else {
              this.addLog('error', `获取设备信息失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.ALIAS:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              // 读取模式返回别名字符串
              if (msg.payload.length > 1) {
                const alias = this.bytesToString(msg.payload.slice(1));
                const result = { ack, alias, operation: 'read' };
                console.log('=== 别名解析结果 ===', result);
                this.addLog('success', `设备别名: ${alias}`);
                uni.showToast({ title: `别名: ${alias}`, icon: 'none', duration: 3000 });
              } else {
                const result = { ack, operation: 'write', success: true };
                console.log('=== 别名解析结果 ===', result);
                this.addLog('success', '设置别名成功');
                uni.showToast({ title: '设置别名成功', icon: 'success' });
              }
            } else {
              const result = { ack, success: false };
              console.log('=== 别名解析结果 ===', result);
              this.addLog('error', `别名操作失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.FILE_BOOTLOAD:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            const result = { ack, success: ack === ACK_CODE.SUCCESS };
            console.log('=== 进入Bootloader解析结果 ===', result);
            if (ack === ACK_CODE.SUCCESS) {
              this.addLog('success', '设备已进入Bootloader模式');
              uni.showToast({ title: '已进入Bootloader', icon: 'success' });
            } else {
              this.addLog('error', `进入Bootloader失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.FILE_LIST:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              // 解析文件列表
              // 格式: ACK(1) + 文件条目...
              const fileListStr = this.bytesToString(msg.payload.slice(1));
              const files = fileListStr ? fileListStr.split('\0').filter(f => f) : [];
              const result = { ack, count: files.length, files };
              console.log('=== 文件列表解析结果 ===', result);
              this.addLog('success', `文件列表:`);
              if (files.length > 0) {
                files.forEach(file => {
                  this.addLog('info', `  ${file}`);
                });
                uni.showToast({ title: `共${files.length}个文件`, icon: 'none', duration: 3000 });
              } else {
                this.addLog('info', '  (空目录)');
              }
            } else {
              const result = { ack, success: false };
              console.log('=== 文件列表解析结果 ===', result);
              this.addLog('error', `获取文件列表失败: ACK=${ack}`);
            }
          }
          break;
          
        case MSG_ID.LANGUAGE_LIST:
          if (msg.type === FRAME_TYPE.ACK && msg.payload) {
            const ack = msg.payload[0];
            if (ack === ACK_CODE.SUCCESS) {
              // 解析语言列表
              // 格式: ACK(1) + Language[Len][2] (每个语言2字节)
              const languages = [];
              for (let i = 1; i + 1 < msg.payload.length; i += 2) {
                const langCode = String.fromCharCode(msg.payload[i], msg.payload[i + 1]);
                languages.push(langCode);
              }
              const result = { ack, count: languages.length, languages };
              console.log('=== 语言列表解析结果 ===', result);
              this.addLog('success', `支持的语言: ${languages.length}种`);
              languages.forEach(lang => {
                this.addLog('info', `  ${lang}`);
              });
              uni.showToast({ title: `支持${languages.length}种语言`, icon: 'none', duration: 3000 });
            } else {
              const result = { ack, success: false };
              console.log('=== 语言列表解析结果 ===', result);
              this.addLog('error', `获取语言列表失败: ACK=${ack}`);
            }
          }
          break;
          
        default:
          if (msg.payload) {
            this.addLog('info', `Payload: ${this.bufferToHex(msg.payload)}`);
          }
      }
      
      // 刷新CFDLink设备列表
      this.refreshCFDLinkDevices();
    },
    
    // 初始化蓝牙
    async initBluetoothAdapter() {
      try {
        await this.bleManager.initBluetoothAdapter();
        this.addLog('success', '蓝牙适配器初始化成功');
        uni.showToast({ title: '蓝牙已就绪', icon: 'success' });
      } catch (e) {
        this.addLog('error', `蓝牙初始化失败: ${e.errMsg || e.message || e}`);
        uni.showToast({ title: '请开启蓝牙', icon: 'none' });
      }
    },
    
    // 开始扫描
    async startScan() {
      try {
        this.isScanning = true;
        await this.bleManager.startDeviceDiscovery({ filterNoName: true });
        this.addLog('info', '开始扫描设备...');
      } catch (e) {
        this.isScanning = false;
        this.addLog('error', `扫描失败: ${e.errMsg || e.message || e}`);
      }
    },
    
    // 停止扫描
    async stopScan() {
      try {
        this.isScanning = false;
        await this.bleManager.stopDeviceDiscovery();
        this.addLog('info', '停止扫描');
      } catch (e) {
        this.addLog('error', `停止扫描失败: ${e.errMsg || e.message || e}`);
      }
    },
    
    // 清空设备列表
    clearDevices() {
      this.bleManager.devices = [];
    },
    
    // 点击设备
    async onDeviceClick(device) {
      if (this.bleManager.connectedDeviceId === device.deviceId) {
        // 已连接，显示操作菜单
        uni.showActionSheet({
          itemList: ['断开连接'],
          success: (res) => {
            if (res.tapIndex === 0) {
              this.disconnectDevice();
            }
          }
        });
        return;
      }
      
      // 连接设备
      uni.showLoading({ title: '连接中...' });
      try {
        await this.bleManager.connect(device.deviceId);
        uni.hideLoading();
        uni.showToast({ title: '连接成功', icon: 'success' });
        this.addLog('success', `已连接: ${device.name || device.deviceId}`);
      } catch (e) {
        uni.hideLoading();
        this.addLog('error', `连接失败: ${e.errMsg || e.message || e}`);
        uni.showToast({ title: '连接失败', icon: 'none' });
      }
    },
    
    // 断开连接
    async disconnectDevice() {
      try {
        await this.bleManager.disconnect();
        this.addLog('info', '已断开连接');
        uni.showToast({ title: '已断开', icon: 'success' });
      } catch (e) {
        this.addLog('error', `断开失败: ${e.errMsg || e.message || e}`);
      }
    },
    
    // 选择CFDLink设备
    selectCFDLinkDevice(device) {
      this.targetVid = device.id.vid.toString();
      this.targetPid = device.id.pid.toString();
      this.targetChid = device.id.chid.toString();
      this.addLog('info', `已选择设备: ${device.id.vid}-${device.id.pid}-${device.id.chid}`);
    },
    
    // 获取设备名
    async getDeviceName() {
      try {
        await this.bleManager.getDeviceName(this.targetId);
        this.addLog('send', '请求设备名...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取版本
    async getDeviceVersion() {
      try {
        await this.bleManager.getDeviceVersion(this.targetId);
        this.addLog('send', '请求版本...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取SN
    async getDeviceSN() {
      try {
        await this.bleManager.getDeviceSN(this.targetId);
        this.addLog('send', '请求SN...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 同步时间
    async syncTime() {
      try {
        await this.bleManager.syncTime(this.targetId);
        this.addLog('send', '同步时间...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取设备信息
    async getDeviceInfo() {
      try {
        await this.bleManager.getDeviceInfo(this.targetId);
        this.addLog('send', '请求设备信息...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取设备别名
    async getDeviceAlias() {
      try {
        await this.bleManager.getDeviceAlias(this.targetId);
        this.addLog('send', '请求设备别名...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 设置设备别名
    async setDeviceAlias() {
      try {
        if (!this.deviceAlias) {
          uni.showToast({ title: '请输入别名', icon: 'none' });
          return;
        }
        await this.bleManager.setDeviceAlias(this.targetId, this.deviceAlias);
        this.addLog('send', `设置别名: ${this.deviceAlias}`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取文件列表
    async getFileList() {
      try {
        const dir = this.fileListDir || '/';
        await this.bleManager.getFileList(this.targetId, dir);
        this.addLog('send', `请求文件列表: ${dir}`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 进入Bootloader模式 (0x0008)
    async enterBootloader() {
      try {
        this.addLog('send', '发送进入Bootloader命令 (0x0008, type=2 CFDL模式)...');
        await this.bleManager.enterBootloader(this.targetId);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 从服务器下载固件
    async downloadFirmwareFromServer() {
      if (this.isDownloadingFirmware) {
        return;
      }
      
      this.isDownloadingFirmware = true;
      this.downloadProgress = 0;
      this.addLog('info', `开始从服务器下载固件: ${this.firmwareServerUrl}`);
      
      try {
        const downloadTask = uni.downloadFile({
          url: this.firmwareServerUrl,
          success: (res) => {
            if (res.statusCode === 200) {
              this.addLog('success', '固件下载成功，正在读取文件...');
              
              // 读取下载的文件
              // #ifdef MP-WEIXIN
              const fs = wx.getFileSystemManager();
              fs.readFile({
                filePath: res.tempFilePath,
                success: (readRes) => {
                  this.dfuFileData = new Uint8Array(readRes.data);
                  this.dfuFileName = 'new.dfu (服务器)';
                  this.dfuFileSize = this.dfuFileData.length;
                  this.addLog('success', `固件文件加载成功: ${this.formatFileSize(this.dfuFileSize)}`);
                  uni.showToast({ title: '固件下载成功', icon: 'success' });
                },
                fail: (err) => {
                  this.addLog('error', `读取下载文件失败: ${err.errMsg}`);
                  uni.showToast({ title: '读取文件失败', icon: 'none' });
                }
              });
              // #endif
            } else {
              this.addLog('error', `下载失败，状态码: ${res.statusCode}`);
              uni.showToast({ title: `下载失败: ${res.statusCode}`, icon: 'none' });
            }
          },
          fail: (err) => {
            this.addLog('error', `下载固件失败: ${err.errMsg || err}`);
            uni.showToast({ title: '下载失败，请检查网络', icon: 'none' });
          },
          complete: () => {
            this.isDownloadingFirmware = false;
            this.downloadProgress = 0;
          }
        });
        
        // 监听下载进度
        downloadTask.onProgressUpdate((res) => {
          this.downloadProgress = res.progress;
        });
        
      } catch (e) {
        this.isDownloadingFirmware = false;
        this.downloadProgress = 0;
        this.addLog('error', `下载异常: ${e.message || e}`);
        uni.showToast({ title: '下载异常', icon: 'none' });
      }
    },
    
    // 选择DFU固件文件 (从微信聊天记录中选择)
    selectDFUFile() {
      // #ifdef MP-WEIXIN
      wx.chooseMessageFile({
        count: 1,
        type: 'file',
        success: (res) => {
          if (res.tempFiles && res.tempFiles.length > 0) {
            const file = res.tempFiles[0];
            this.dfuFileName = file.name;
            this.dfuFileSize = file.size;
            
            this.addLog('info', `已选择文件: ${file.name}`);
            
            // 读取文件内容
            const fs = wx.getFileSystemManager();
            fs.readFile({
              filePath: file.path,
              success: (readRes) => {
                this.dfuFileData = new Uint8Array(readRes.data);
                this.addLog('success', `固件文件加载成功: ${this.formatFileSize(file.size)}`);
              },
              fail: (err) => {
                this.addLog('error', `读取文件失败: ${err.errMsg}`);
                this.dfuFileData = null;
                this.dfuFileName = '';
                this.dfuFileSize = 0;
              }
            });
          }
        },
        fail: (err) => {
          if (err.errMsg && !err.errMsg.includes('cancel')) {
            this.addLog('error', `选择文件失败: ${err.errMsg}`);
          }
        }
      });
      // #endif
      
      // #ifndef MP-WEIXIN
      uni.showToast({ title: '请在微信小程序中使用', icon: 'none' });
      // #endif
    },
    
    // 开始DFU升级
    async startDFUUpgrade() {
      if (!this.dfuFileData) {
        uni.showToast({ title: '请先选择固件文件', icon: 'none' });
        return;
      }
      
      this.dfuState = 1;
      this.dfuProgress = 0;
      this.dfuStatusText = '准备升级...';
      this.dfuErrorMsg = '';
      
      this.addLog('info', `开始固件升级: ${this.dfuFileName}`);
      
      try {
        await this.bleManager.startFirmwareUpgrade(this.targetId, this.dfuFileData, {
          fileName: this.dfuFileName,
          onProgress: (info) => {
            this.dfuProgress = info.progress;
            this.dfuStatusText = info.message;
            if (info.stage === 'transfer' && info.current % 100 === 0) {
              this.addLog('info', `传输进度: ${info.current}/${info.total}`);
            }
          },
          onStateChange: (info) => {
            this.dfuState = info.state;
            this.dfuStatusText = info.stateName;
            this.addLog('info', `升级状态: ${info.stateName}`);
          },
          onComplete: (info) => {
            this.dfuState = 6;
            this.dfuProgress = 100;
            this.addLog('success', '固件升级成功!');
            uni.showToast({ title: '升级成功', icon: 'success' });
          },
          onError: (info) => {
            this.dfuState = 7;
            this.dfuErrorMsg = info.message;
            this.addLog('error', `固件升级失败: ${info.message}`);
            uni.showToast({ title: '升级失败', icon: 'none' });
          }
        });
      } catch (e) {
        this.dfuState = 7;
        this.dfuErrorMsg = e.message || '未知错误';
        this.addLog('error', `固件升级异常: ${e.message || e}`);
      }
    },
    
    // 取消DFU升级
    cancelDFUUpgrade() {
      this.bleManager.cancelFirmwareUpgrade();
      this.dfuState = 0;
      this.dfuProgress = 0;
      this.dfuStatusText = '';
      this.addLog('info', '已取消固件升级');
    },
    
    // 格式化文件大小
    formatFileSize(bytes) {
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
      return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    },
    
    // 获取简洁属性
    async getSAttribute() {
      try {
        const attId = parseInt(this.sattributeId) || 0;
        await this.bleManager.getSAttribute(this.targetId, attId);
        this.addLog('send', `请求属性[${attId}]...`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 设置简洁属性
    async setSAttribute() {
      try {
        const attId = parseInt(this.sattributeId) || 0;
        const data = this.hexToBytes(this.sattributeValue);
        await this.bleManager.setSAttribute(this.targetId, attId, data);
        this.addLog('send', `设置属性[${attId}]...`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取全部属性
    async getSAttributeAll() {
      try {
        await this.bleManager.getSAttributeAll(this.targetId);
        this.addLog('send', '请求全部属性...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 订阅属性
    async subscribeSAttribute() {
      try {
        await this.bleManager.subscribeSAttribute(this.targetId);
        this.addLog('send', '订阅属性...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 取消订阅属性
    async unsubscribeSAttribute() {
      try {
        await this.bleManager.unsubscribeSAttribute(this.targetId);
        this.addLog('send', '取消订阅属性...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取语言列表
    async getLanguageList() {
      try {
        await this.bleManager.getLanguageList(this.targetId);
        this.addLog('send', '请求语言列表...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 获取电量 (属性ID=1)
    async getBatteryLevel() {
      try {
        await this.bleManager.getSAttribute(this.targetId, 1);
        this.addLog('send', '请求电量 (属性ID=1)...');
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 发送透传
    async sendAnything() {
      try {
        const data = this.hexToBytes(this.anythingData);
        await this.bleManager.sendAnything(this.targetId, data);
        this.addLog('send', `透传: ${this.anythingData}`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 发送自定义Hex
    async sendCustomHex() {
      try {
        const data = this.hexToBytes(this.customHexData);
        await this.bleManager.writeBLECharacteristicValue(data.buffer);
        this.addLog('send', `自定义: ${this.customHexData}`);
      } catch (e) {
        this.addLog('error', `发送失败: ${e.message || e}`);
      }
    },
    
    // 刷新CFDLink设备列表
    refreshCFDLinkDevices() {
      this.cfdlinkDevices = this.bleManager.getCFDLinkDevices();
    },
    
    // 启动刷新定时器
    startRefreshTimer() {
      this.refreshTimer = setInterval(() => {
        this.refreshCFDLinkDevices();
      }, 1000);
    },
    
    // 停止刷新定时器
    stopRefreshTimer() {
      if (this.refreshTimer) {
        clearInterval(this.refreshTimer);
        this.refreshTimer = null;
      }
    },
    
    // 添加日志
    addLog(type, content) {
      const now = new Date();
      const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${now.getMilliseconds().toString().padStart(3, '0')}`;
      
      // 使用 Vue 响应式方式添加
      const newLog = { type, content, time };
      this.logs = [...this.logs, newLog];
      
      // 限制日志数量
      if (this.logs.length > 200) {
        this.logs = this.logs.slice(50);
      }
      
      // 滚动到底部
      this.$nextTick(() => {
        this.scrollToLog = 'log-' + (this.logs.length - 1);
      });
    },
    
    // 清空日志
    clearLogs() {
      this.logs = [];
    },
    
    // 工具函数
    bufferToHex(buffer) {
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ');
    },
    
    hexToBytes(hex) {
      const cleanHex = hex.replace(/\s+/g, '');
      if (cleanHex.length === 0) return new Uint8Array(0);
      const bytes = new Uint8Array(cleanHex.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
      }
      return bytes;
    },
    
    bytesToString(bytes) {
      let str = '';
      const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === 0) break;
        str += String.fromCharCode(arr[i]);
      }
      return str;
    },
    
    formatRuntime(ms) {
      const seconds = Math.floor(ms / 1000);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
      } else if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
      } else {
        return `${seconds}s`;
      }
    },
    
    // ==================== 录音文件传输方法 ====================
    
    // 获取录音文件列表
    async getRecordingFileList() {
      try {
        this.recordingTransferState = 1;
        this.recordingTransferStatus = '获取文件列表...';
        this.recordingFiles = [];
        await this.bleManager.getRecordingFileList(20, this.directSendMode);
        this.addLog('send', `请求录音文件列表... (${this.directSendMode ? '直接发送' : 'CFDLink封装'})`);
      } catch (e) {
        this.recordingTransferState = 5;
        this.recordingTransferError = e.message || '获取列表失败';
        this.addLog('error', `获取录音列表失败: ${e.message || e}`);
      }
    },
    
    // 选择录音文件
    selectRecordingFile(file) {
      this.selectedRecordingFile = file;
      this.recordingFileInfo = null;
      this.addLog('info', `选中文件: ${file.fileName}`);
    },
    
    // 获取选中文件的信息
    async getSelectedFileInfo() {
      if (!this.selectedRecordingFile) {
        uni.showToast({ title: '请先选择文件', icon: 'none' });
        return;
      }
      
      try {
        this.recordingTransferState = 2;
        this.recordingTransferStatus = '获取文件信息...';
        await this.bleManager.requestRecordingFileInfo(this.selectedRecordingFile.timestamp);
        this.addLog('send', `请求文件信息: ${this.selectedRecordingFile.fileName}`);
      } catch (e) {
        this.recordingTransferState = 5;
        this.recordingTransferError = e.message || '获取信息失败';
        this.addLog('error', `获取文件信息失败: ${e.message || e}`);
      }
    },
    
    // 开始下载选中的文件
    async startDownloadFile() {
      if (!this.selectedRecordingFile) {
        uni.showToast({ title: '请先选择文件', icon: 'none' });
        return;
      }
      
      try {
        // ⚠️ 重要：停止心跳，避免干扰文件传输
        this.bleManager.stopHeartbeat();
        this.addLog('info', '已停止心跳，开始文件传输');
        
        // 步骤1: 先获取文件信息 (0x81)
        this.recordingTransferState = 2;
        this.recordingTransferStatus = '获取文件信息...';
        this.recordingTransferError = '';
        this.addLog('send', `请求文件信息 (0x81): ${this.selectedRecordingFile.fileName}`);
        
        await this.bleManager.requestRecordingFileInfo(this.selectedRecordingFile.timestamp);
        
        // 等待文件信息返回 (最多等待 3 秒)
        await new Promise((resolve, reject) => {
          let timeout = setTimeout(() => {
            reject(new Error('获取文件信息超时'));
          }, 3000);
          
          const checkInfo = setInterval(() => {
            if (this.recordingFileInfo) {
              clearInterval(checkInfo);
              clearTimeout(timeout);
              resolve();
            }
          }, 100);
        });
        
        this.addLog('success', `文件信息: ${(this.recordingFileInfo.fileSize / 1024).toFixed(2)} KB, ${this.recordingFileInfo.totalPackets} 包`);
        
        // 步骤2: 开始传输 (0x82)
        this.recordingTransferState = 3;
        this.recordingTransferProgress = 0;
        this.recordingTransferStatus = '开始传输...';
        
        await this.bleManager.startRecordingFileDownload(this.selectedRecordingFile.timestamp, 0);
        this.addLog('send', `开始下载 (0x82): ${this.selectedRecordingFile.fileName}`);
      } catch (e) {
        this.recordingTransferState = 5;
        this.recordingTransferError = e.message || '下载失败';
        this.addLog('error', `下载失败: ${e.message || e}`);
        // 传输失败，重新启动心跳
        this.bleManager.startHeartbeat();
        this.addLog('info', '已重新启动心跳');
      }
    },
    
    // 取消下载
    cancelDownload() {
      this.bleManager.resetFileTransfer();
      this.recordingTransferState = 0;
      // 取消下载，重新启动心跳
      this.bleManager.startHeartbeat();
      this.addLog('info', '已重新启动心跳');
      this.recordingTransferProgress = 0;
      this.recordingTransferStatus = '';
      this.addLog('info', '已取消下载');
    },
    
    // 手动完成传输
    manualCompleteTransfer() {
      if (this.bleManager.fileTransfer) {
        this.addLog('info', '手动完成传输...');
        this.bleManager.fileTransfer.manualCompleteTransfer();
      }
    },
    
    // 保存录音文件
    saveRecordingFile(result) {
      // #ifdef MP-WEIXIN
      const fs = wx.getFileSystemManager();
      const filePath = `${wx.env.USER_DATA_PATH}/${result.fileName}`;
      
      try {
        // 将 Uint8Array 转换为 ArrayBuffer
        const buffer = result.data.buffer.slice(
          result.data.byteOffset,
          result.data.byteOffset + result.data.byteLength
        );
        
        fs.writeFile({
          filePath: filePath,
          data: buffer,
          success: () => {
            this.addLog('success', `文件已保存: ${filePath}`);
            
            // 添加到已下载列表
            this.downloadedFiles.push({
              fileName: result.fileName,
              filePath: filePath,
              fileSize: result.fileSize,
              timestamp: result.timestamp,
              downloadTime: Date.now()
            });
            
            uni.showToast({ title: '文件已保存', icon: 'success' });
          },
          fail: (err) => {
            this.addLog('error', `保存文件失败: ${err.errMsg}`);
          }
        });
      } catch (e) {
        this.addLog('error', `保存文件异常: ${e.message || e}`);
      }
      // #endif
      
      // #ifndef MP-WEIXIN
      // 非微信小程序环境，暂存到内存
      this.downloadedFiles.push({
        fileName: result.fileName,
        fileSize: result.fileSize,
        timestamp: result.timestamp,
        data: result.data,
        downloadTime: Date.now()
      });
      this.addLog('info', '文件已暂存到内存');
      // #endif
    },
    
    // 播放录音文件
    playRecordingFile(file) {
      // #ifdef MP-WEIXIN
      if (file.filePath) {
        const innerAudioContext = wx.createInnerAudioContext();
        innerAudioContext.src = file.filePath;
        innerAudioContext.play();
        this.addLog('info', `正在播放: ${file.fileName}`);
        
        innerAudioContext.onEnded(() => {
          this.addLog('info', '播放结束');
        });
        
        innerAudioContext.onError((err) => {
          this.addLog('error', `播放失败: ${err.errMsg || err}`);
        });
      }
      // #endif
    },
    
    // 分享/导出录音文件
    shareRecordingFile(file) {
      // #ifdef MP-WEIXIN
      if (file.filePath) {
        wx.shareFileMessage({
          filePath: file.filePath,
          success: () => {
            this.addLog('success', '文件分享成功');
          },
          fail: (err) => {
            if (!err.errMsg.includes('cancel')) {
              this.addLog('error', `分享失败: ${err.errMsg}`);
            }
          }
        });
      }
      // #endif
    },
    
    // 删除已下载的文件
    deleteDownloadedFile(index) {
      const file = this.downloadedFiles[index];
      
      // #ifdef MP-WEIXIN
      if (file.filePath) {
        const fs = wx.getFileSystemManager();
        fs.unlink({
          filePath: file.filePath,
          success: () => {
            this.downloadedFiles.splice(index, 1);
            this.addLog('info', `已删除: ${file.fileName}`);
          },
          fail: (err) => {
            this.addLog('error', `删除失败: ${err.errMsg}`);
          }
        });
      } else {
        this.downloadedFiles.splice(index, 1);
      }
      // #endif
      
      // #ifndef MP-WEIXIN
      this.downloadedFiles.splice(index, 1);
      // #endif
    },
    
    // ==================== 实时音频流方法 ====================
    
    // 开启音频流
    async startAudioStream() {
      try {
        // 先清空状态，等设备确认后再激活
        this.audioStreamBufferCount = 0;
        this.audioStreamTotalBytes = 0;
        await this.bleManager.startAudioStream();
        this.addLog('send', '请求开启音频流...');
      } catch (e) {
        this.audioStreamActive = false;
        this.addLog('error', `开启音频流失败: ${e.message || e}`);
      }
    },
    
    // 停止音频流
    async stopAudioStream() {
      try {
        await this.bleManager.stopAudioStream();
        this.addLog('send', '请求停止音频流...');
      } catch (e) {
        this.addLog('error', `停止音频流失败: ${e.message || e}`);
      }
    },
    
    // 保存并分享音频流数据
    saveAndShareAudio() {
      const audioData = this.bleManager.getAudioStreamData();
      if (audioData.length === 0) {
        uni.showToast({ title: '没有音频数据', icon: 'none' });
        return;
      }
      
      // #ifdef MP-WEIXIN
      const fs = wx.getFileSystemManager();
      const timestamp = new Date();
      const dateStr = `${timestamp.getFullYear()}${(timestamp.getMonth()+1).toString().padStart(2,'0')}${timestamp.getDate().toString().padStart(2,'0')}_${timestamp.getHours().toString().padStart(2,'0')}${timestamp.getMinutes().toString().padStart(2,'0')}${timestamp.getSeconds().toString().padStart(2,'0')}`;
      const fileName = `audio_${dateStr}.opus`;
      const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
      
      try {
        const buffer = audioData.buffer.slice(
          audioData.byteOffset,
          audioData.byteOffset + audioData.byteLength
        );
        
        fs.writeFile({
          filePath: filePath,
          data: buffer,
          success: () => {
            this.addLog('success', `✅ 音频已保存: ${fileName}`);
            this.addLog('info', `大小: ${this.formatFileSize(audioData.length)}`);
            
            // 添加到已下载列表
            this.downloadedFiles.push({
              fileName: fileName,
              filePath: filePath,
              fileSize: audioData.length,
              timestamp: Date.now(),
              downloadTime: Date.now(),
              isOpus: true
            });
            
            // 询问是否分享
            uni.showModal({
              title: '保存成功',
              content: `文件: ${fileName}\n大小: ${this.formatFileSize(audioData.length)}\n\n是否分享到微信?`,
              confirmText: '分享',
              cancelText: '关闭',
              success: (res) => {
                if (res.confirm) {
                  wx.shareFileMessage({
                    filePath: filePath,
                    success: () => {
                      this.addLog('success', '文件分享成功');
                    },
                    fail: (err) => {
                      if (!err.errMsg.includes('cancel')) {
                        this.addLog('error', `分享失败: ${err.errMsg}`);
                      }
                    }
                  });
                }
              }
            });
          },
          fail: (err) => {
            this.addLog('error', `保存音频流失败: ${err.errMsg}`);
            uni.showToast({ title: '保存失败', icon: 'none' });
          }
        });
      } catch (e) {
        this.addLog('error', `保存音频流异常: ${e.message || e}`);
      }
      // #endif
      
      // #ifndef MP-WEIXIN
      this.addLog('info', '非微信小程序环境，音频数据已在内存中');
      // #endif
    },
    
    // 保存原始音频流数据 (Opus 编码)
    saveAudioStreamRaw() {
      this.saveAndShareAudio();
    },
    
    // 分析音频数据格式
    async analyzeAudioData() {
      const audioData = this.bleManager.getAudioStreamData();
      if (audioData.length === 0) {
        uni.showToast({ title: '没有音频数据', icon: 'none' });
        return;
      }
      
      this.addLog('info', `开始分析音频数据, 大小: ${this.formatFileSize(audioData.length)}`);
      
      try {
        // 分析数据格式 (内联实现，避免导入问题)
        const analysis = {
          totalBytes: audioData.length,
          frameCount: 0,
          frameHeaders: [],
          possibleFormat: 'unknown'
        };

        // 查找 "KA" (0x4B 0x41) 标记
        for (let i = 0; i < audioData.length - 1; i++) {
          if (audioData[i] === 0x4B && audioData[i + 1] === 0x41) {
            analysis.frameCount++;
            if (analysis.frameHeaders.length < 10) {
              analysis.frameHeaders.push({
                offset: i,
                nextByte: audioData[i + 2],
                preview: Array.from(audioData.slice(i, Math.min(i + 10, audioData.length)))
                  .map(b => b.toString(16).padStart(2, '0')).join(' ')
              });
            }
          }
        }

        // 检查格式
        if (audioData.length >= 4 && audioData[0] === 0x4F && audioData[1] === 0x67 && 
            audioData[2] === 0x67 && audioData[3] === 0x53) {
          analysis.possibleFormat = 'OGG';
        } else if (analysis.frameCount > 0) {
          analysis.possibleFormat = 'Opus frames with KA headers';
        }
        
        this.addLog('info', `=== 音频数据分析结果 ===`);
        this.addLog('info', `总字节数: ${analysis.totalBytes}`);
        this.addLog('info', `检测到帧数: ${analysis.frameCount}`);
        this.addLog('info', `可能的格式: ${analysis.possibleFormat}`);
        
        if (analysis.frameHeaders.length > 0) {
          this.addLog('info', `前几个帧头:`);
          analysis.frameHeaders.forEach((h, i) => {
            this.addLog('info', `  [${i}] @${h.offset}: ${h.preview}`);
          });
        }
        
        // 显示前 100 字节的十六进制
        const preview = Array.from(audioData.slice(0, 100))
          .map(b => b.toString(16).padStart(2, '0')).join(' ');
        this.addLog('info', `数据预览: ${preview}...`);
        
        this.audioAnalysisResult = `格式: ${analysis.possibleFormat}, ${analysis.frameCount} 帧`;
        
      } catch (e) {
        this.addLog('error', `分析异常: ${e.message || e}`);
        this.audioAnalysisResult = '分析失败';
        console.error('分析异常:', e);
      }
    },
    
    // 清空音频流缓冲区
    clearAudioStream() {
      this.bleManager.clearAudioStreamBuffer();
      this.audioStreamBufferCount = 0;
      this.audioStreamTotalBytes = 0;
      this.audioAnalysisResult = '';
      this.addLog('info', '音频流缓冲区已清空');
    },
    
    // 解码并播放音频
    async decodeAndPlayAudio() {
      const audioData = this.bleManager.getAudioStreamData();
      if (audioData.length === 0) {
        uni.showToast({ title: '没有音频数据', icon: 'none' });
        return;
      }
      
      if (!this.wxwasmSupported) {
        uni.showToast({ title: 'WXWebAssembly 不可用', icon: 'none' });
        return;
      }
      
      this.isDecodingAudio = true;
      this.audioAnalysisResult = '正在初始化解码器...';
      this.addLog('info', `开始解码, 原始数据: ${this.formatFileSize(audioData.length)}`);
      
      try {
        // 创建解码器
        const decoder = new WXOpusDecoder(OPUS_CONFIG.sampleRate, OPUS_CONFIG.channels);
        const initSuccess = await decoder.init();
        
        if (!initSuccess) {
          this.addLog('error', 'Opus 解码器初始化失败');
          this.audioAnalysisResult = '解码器初始化失败';
          this.isDecodingAudio = false;
          
          uni.showModal({
            title: '解码失败',
            content: '解码器初始化失败，是否保存原始数据？',
            confirmText: '保存',
            success: (res) => {
              if (res.confirm) {
                this.saveAndShareAudio();
              }
            }
          });
          return;
        }
        
        // 提取 Opus 帧
        this.audioAnalysisResult = '提取 Opus 帧...';
        const parser = new OpusFrameParser();
        parser.append(audioData);
        const frames = parser.extractFrames();
        this.addLog('info', `提取到 ${frames.length} 个 Opus 帧`);
        
        if (frames.length === 0) {
          this.addLog('warn', '未能提取到有效的 Opus 帧');
          this.audioAnalysisResult = '无有效帧';
          decoder.destroy();
          this.isDecodingAudio = false;
          return;
        }
        
        // 解码
        this.audioAnalysisResult = `解码 ${frames.length} 帧...`;
        const pcmData = decoder.decodeFrames(frames);
        decoder.destroy();
        
        if (pcmData.length === 0) {
          this.addLog('error', '解码结果为空');
          this.audioAnalysisResult = '解码失败';
          this.isDecodingAudio = false;
          return;
        }
        
        this.addLog('success', `解码完成, PCM 样本数: ${pcmData.length}`);
        const durationSec = pcmData.length / OPUS_CONFIG.sampleRate;
        this.addLog('info', `音频时长: ${durationSec.toFixed(2)} 秒`);
        
        // 生成 WAV
        this.audioAnalysisResult = '生成 WAV...';
        const wavBuffer = pcmToWav(pcmData, OPUS_CONFIG.sampleRate, OPUS_CONFIG.channels);
        this.addLog('info', `WAV 大小: ${this.formatFileSize(wavBuffer.byteLength)}`);
        
        // 保存并播放
        // #ifdef MP-WEIXIN
        const fs = wx.getFileSystemManager();
        const fileName = `decoded_${Date.now()}.wav`;
        const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
        
        fs.writeFile({
          filePath: filePath,
          data: wavBuffer,
          success: () => {
            this.addLog('success', `WAV 已保存: ${fileName}`);
            
            // 添加到列表
            this.downloadedFiles.push({
              fileName: fileName,
              filePath: filePath,
              fileSize: wavBuffer.byteLength,
              timestamp: Date.now(),
              downloadTime: Date.now()
            });
            
            // 播放
            this.audioAnalysisResult = '▶️ 播放中...';
            const audio = wx.createInnerAudioContext();
            audio.src = filePath;
            
            audio.onPlay(() => {
              this.addLog('info', '▶️ 开始播放');
            });
            
            audio.onEnded(() => {
              this.addLog('info', '⏹️ 播放结束');
              this.audioAnalysisResult = `✅ 播放完成 (${durationSec.toFixed(1)}s)`;
              audio.destroy();
            });
            
            audio.onError((err) => {
              this.addLog('error', `播放失败: ${err.errMsg || JSON.stringify(err)}`);
              this.audioAnalysisResult = '播放失败';
            });
            
            audio.play();
          },
          fail: (err) => {
            this.addLog('error', `保存失败: ${err.errMsg}`);
            this.audioAnalysisResult = '保存失败';
          }
        });
        // #endif
        
      } catch (e) {
        this.addLog('error', `解码异常: ${e.message || e}`);
        this.audioAnalysisResult = `解码失败: ${e.message}`;
        console.error('解码异常:', e);
      } finally {
        this.isDecodingAudio = false;
      }
    }
  }
};
</script>

<style>
.container {
  padding: 20rpx;
  background-color: #1a1a2e;
  min-height: 100vh;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30rpx;
}

.title {
  font-size: 40rpx;
  font-weight: bold;
  color: #00d9ff;
}

.version {
  font-size: 24rpx;
  color: #666;
}

.status-bar {
  display: flex;
  justify-content: space-around;
  background: linear-gradient(135deg, #16213e 0%, #1a1a2e 100%);
  border-radius: 16rpx;
  padding: 20rpx;
  margin-bottom: 30rpx;
  border: 1rpx solid #0f3460;
}

.status-item {
  display: flex;
  align-items: center;
}

.status-label {
  font-size: 26rpx;
  color: #888;
  margin-right: 10rpx;
}

.status-value {
  font-size: 26rpx;
  font-weight: bold;
}

.status-on {
  color: #00ff88;
}

.status-off {
  color: #ff4757;
}

.button-group {
  margin-bottom: 30rpx;
}

.btn-row {
  display: flex;
  gap: 20rpx;
  margin-top: 20rpx;
}

.btn {
  border-radius: 12rpx;
  font-size: 28rpx;
  padding: 20rpx 30rpx;
  border: none;
}

.btn-primary {
  background: linear-gradient(135deg, #00d9ff 0%, #0099cc 100%);
  color: #fff;
}

.btn-primary[disabled] {
  background: #333;
  color: #666;
}

.btn-secondary {
  flex: 1;
  background: linear-gradient(135deg, #0f3460 0%, #16213e 100%);
  color: #00d9ff;
  border: 1rpx solid #0f3460;
}

.btn-secondary[disabled] {
  background: #222;
  color: #444;
  border-color: #333;
}

.btn-action {
  background: linear-gradient(135deg, #0f3460 0%, #16213e 100%);
  color: #00d9ff;
  border: 1rpx solid #0f3460;
  margin-top: 10rpx;
}

.btn-small {
  flex: 1;
  background: #0f3460;
  color: #00d9ff;
  padding: 16rpx;
  font-size: 24rpx;
}

.btn-danger {
  background: linear-gradient(135deg, #ff4757 0%, #cc0033 100%);
  color: #fff;
  margin-top: 20rpx;
}

.section {
  background: linear-gradient(135deg, #16213e 0%, #1a1a2e 100%);
  border-radius: 16rpx;
  padding: 20rpx;
  margin-bottom: 30rpx;
  border: 1rpx solid #0f3460;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
  padding-bottom: 15rpx;
  border-bottom: 1rpx solid #0f3460;
}

.section-title {
  font-size: 30rpx;
  font-weight: bold;
  color: #00d9ff;
}

.section-action {
  font-size: 24rpx;
  color: #ff4757;
}

.device-list {
  max-height: 300rpx;
}

.cfdlink-list {
  max-height: 200rpx;
}

.empty-tip {
  text-align: center;
  padding: 40rpx;
}

.empty-tip text {
  color: #666;
  font-size: 26rpx;
}

.device-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20rpx;
  background: rgba(15, 52, 96, 0.5);
  border-radius: 12rpx;
  margin-bottom: 15rpx;
}

.device-connected {
  border: 1rpx solid #00ff88;
  background: rgba(0, 255, 136, 0.1);
}

.device-info {
  flex: 1;
}

.device-name {
  font-size: 28rpx;
  color: #fff;
  display: block;
  margin-bottom: 8rpx;
}

.device-id {
  font-size: 22rpx;
  color: #666;
  display: block;
}

.device-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.device-rssi {
  font-size: 24rpx;
  color: #00d9ff;
}

.connected-badge {
  font-size: 20rpx;
  color: #00ff88;
  background: rgba(0, 255, 136, 0.2);
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  margin-top: 8rpx;
}

.cfdlink-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 15rpx;
  background: rgba(0, 217, 255, 0.1);
  border-radius: 10rpx;
  margin-bottom: 10rpx;
  border: 1rpx solid rgba(0, 217, 255, 0.3);
}

.cfdlink-info {
  flex: 1;
}

.cfdlink-id {
  font-size: 26rpx;
  color: #00d9ff;
  display: block;
}

.cfdlink-version {
  font-size: 22rpx;
  color: #888;
  display: block;
  margin-top: 5rpx;
}

.cfdlink-meta {
  text-align: right;
}

.cfdlink-state, .cfdlink-runtime {
  font-size: 22rpx;
  color: #666;
  display: block;
}

.input-group {
  margin-bottom: 20rpx;
}

.input-label {
  font-size: 26rpx;
  color: #888;
  display: block;
  margin-bottom: 10rpx;
}

.input-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 10rpx;
}

.input-small {
  flex: 1;
  background: #0f3460;
  border: 1rpx solid #1a4a7a;
  border-radius: 8rpx;
  padding: 15rpx;
  color: #fff;
  font-size: 26rpx;
  text-align: center;
}

.input-medium {
  flex: 2;
  background: #0f3460;
  border: 1rpx solid #1a4a7a;
  border-radius: 8rpx;
  padding: 15rpx;
  color: #fff;
  font-size: 26rpx;
}

.input-full {
  width: 100%;
  background: #0f3460;
  border: 1rpx solid #1a4a7a;
  border-radius: 8rpx;
  padding: 15rpx;
  color: #fff;
  font-size: 26rpx;
  box-sizing: border-box;
  margin-bottom: 10rpx;
}

.input-separator {
  color: #666;
  font-size: 30rpx;
}

.action-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 15rpx;
  margin-bottom: 20rpx;
}

.action-grid .btn-action {
  flex: 0 0 calc(50% - 10rpx);
  margin-top: 0;
  font-size: 24rpx;
  padding: 18rpx;
}

.log-area {
  height: 400rpx;
  background: #0a0a15;
  border-radius: 10rpx;
  padding: 15rpx;
}

.log-item {
  margin-bottom: 10rpx;
  font-size: 22rpx;
  line-height: 1.5;
}

.log-time {
  color: #444;
  margin-right: 10rpx;
}

.log-content {
  word-break: break-all;
}

.log-info .log-content {
  color: #888;
}

.log-send .log-content {
  color: #00d9ff;
}

.log-recv .log-content {
  color: #ffa502;
}

.log-cfdlink .log-content {
  color: #00ff88;
}

.log-success .log-content {
  color: #00ff88;
}

.log-error .log-content {
  color: #ff4757;
}

/* DFU 固件升级样式 */
.dfu-info {
  display: flex;
  justify-content: space-between;
  padding: 15rpx;
  background: rgba(0, 217, 255, 0.1);
  border-radius: 8rpx;
  margin-top: 15rpx;
}

.dfu-filename {
  font-size: 24rpx;
  color: #00d9ff;
}

.dfu-filesize {
  font-size: 24rpx;
  color: #888;
}

.dfu-progress {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(15, 52, 96, 0.5);
  border-radius: 8rpx;
}

.dfu-status {
  font-size: 24rpx;
  color: #00d9ff;
  display: block;
  margin-bottom: 10rpx;
}

.dfu-percent {
  font-size: 22rpx;
  color: #888;
  display: block;
  text-align: right;
  margin-top: 5rpx;
}

.dfu-success {
  margin-top: 15rpx;
  padding: 20rpx;
  background: rgba(0, 255, 136, 0.1);
  border-radius: 8rpx;
  text-align: center;
}

.dfu-success text {
  font-size: 28rpx;
  color: #00ff88;
  font-weight: bold;
}

.dfu-error {
  margin-top: 15rpx;
  padding: 20rpx;
  background: rgba(255, 71, 87, 0.1);
  border-radius: 8rpx;
  text-align: center;
}

.dfu-error text {
  font-size: 24rpx;
  color: #ff4757;
}

.dfu-tip {
  font-size: 22rpx;
  color: #666;
  display: block;
  margin-top: 10rpx;
  line-height: 1.5;
}

/* 固件下载样式 */
.btn-download {
  background: linear-gradient(135deg, #4CAF50, #2E7D32) !important;
}

.download-progress {
  margin: 15rpx 0;
  padding: 15rpx;
  background: rgba(76, 175, 80, 0.1);
  border-radius: 8rpx;
  border: 1rpx solid rgba(76, 175, 80, 0.3);
}

.download-status {
  font-size: 24rpx;
  color: #4CAF50;
  display: block;
  margin-bottom: 10rpx;
}

.download-percent {
  font-size: 22rpx;
  color: #4CAF50;
  display: block;
  text-align: right;
  margin-top: 5rpx;
}

/* 录音文件传输样式 */
.recording-section {
  border-top: 1rpx solid #0f3460;
  padding-top: 20rpx;
  margin-top: 20rpx;
}

.mode-switch {
  display: flex;
  align-items: center;
  margin-bottom: 15rpx;
  padding: 10rpx;
  background: rgba(15, 52, 96, 0.5);
  border-radius: 8rpx;
}

.mode-label {
  font-size: 24rpx;
  color: #888;
  margin-right: 15rpx;
}

.mode-options {
  display: flex;
  gap: 10rpx;
}

.mode-option {
  font-size: 22rpx;
  padding: 8rpx 16rpx;
  border-radius: 6rpx;
  background: rgba(0, 0, 0, 0.3);
  color: #666;
}

.mode-active {
  background: rgba(0, 217, 255, 0.3);
  color: #00d9ff;
  border: 1rpx solid #00d9ff;
}

.recording-list, .downloaded-list {
  margin-top: 15rpx;
  background: rgba(0, 217, 255, 0.05);
  border-radius: 12rpx;
  padding: 15rpx;
  border: 1rpx solid rgba(0, 217, 255, 0.2);
}

.list-title {
  font-size: 26rpx;
  color: #00d9ff;
  display: block;
  margin-bottom: 10rpx;
  font-weight: bold;
}

.recording-scroll, .downloaded-scroll {
  max-height: 300rpx;
}

.recording-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 15rpx;
  background: rgba(15, 52, 96, 0.6);
  border-radius: 8rpx;
  margin-bottom: 10rpx;
  border: 1rpx solid transparent;
}

.recording-item:active {
  background: rgba(0, 217, 255, 0.2);
}

.recording-selected {
  border-color: #00ff88 !important;
  background: rgba(0, 255, 136, 0.1) !important;
}

.recording-info {
  flex: 1;
}

.recording-name {
  font-size: 26rpx;
  color: #fff;
  display: block;
}

.recording-time {
  font-size: 22rpx;
  color: #888;
  display: block;
  margin-top: 4rpx;
}

.recording-actions {
  display: flex;
  align-items: center;
}

.selected-badge {
  color: #00ff88;
  font-size: 28rpx;
  font-weight: bold;
}

.selected-file-info {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(0, 255, 136, 0.1);
  border-radius: 10rpx;
  border: 1rpx solid rgba(0, 255, 136, 0.3);
}

.selected-title {
  font-size: 26rpx;
  color: #00ff88;
  display: block;
  margin-bottom: 10rpx;
}

.btn-download {
  background: linear-gradient(135deg, #00ff88 0%, #00cc66 100%) !important;
  color: #000 !important;
}

.file-info-panel {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(15, 52, 96, 0.5);
  border-radius: 10rpx;
}

.info-title {
  font-size: 26rpx;
  color: #00d9ff;
  display: block;
  margin-bottom: 10rpx;
  font-weight: bold;
}

.info-row {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.info-label {
  font-size: 24rpx;
  color: #888;
}

.info-value {
  font-size: 24rpx;
  color: #fff;
}

.info-md5 {
  font-size: 20rpx;
  word-break: break-all;
  max-width: 400rpx;
  text-align: right;
}

.transfer-progress {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(15, 52, 96, 0.5);
  border-radius: 10rpx;
}

.progress-status {
  font-size: 24rpx;
  color: #00d9ff;
  display: block;
  margin-bottom: 10rpx;
}

.progress-percent {
  font-size: 22rpx;
  color: #888;
  display: block;
  text-align: right;
  margin-top: 5rpx;
}

.transfer-success {
  margin-top: 15rpx;
  padding: 20rpx;
  background: rgba(0, 255, 136, 0.15);
  border-radius: 10rpx;
  text-align: center;
  border: 1rpx solid rgba(0, 255, 136, 0.3);
}

.transfer-success text {
  font-size: 28rpx;
  color: #00ff88;
  font-weight: bold;
}

.transfer-error {
  margin-top: 15rpx;
  padding: 20rpx;
  background: rgba(255, 71, 87, 0.15);
  border-radius: 10rpx;
  text-align: center;
  border: 1rpx solid rgba(255, 71, 87, 0.3);
}

.transfer-error text {
  font-size: 24rpx;
  color: #ff4757;
}

.downloaded-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12rpx;
  background: rgba(15, 52, 96, 0.6);
  border-radius: 8rpx;
  margin-bottom: 8rpx;
}

.downloaded-info {
  flex: 1;
}

.downloaded-name {
  font-size: 24rpx;
  color: #fff;
  display: block;
}

.downloaded-size {
  font-size: 20rpx;
  color: #888;
  display: block;
  margin-top: 4rpx;
}

.downloaded-actions {
  display: flex;
  gap: 15rpx;
}

.action-btn {
  font-size: 32rpx;
  padding: 8rpx;
}

.action-btn:active {
  opacity: 0.6;
}

.action-delete {
  opacity: 0.7;
}

/* 实时音频流样式 */
.audio-stream-section {
  border-top: 1rpx solid #0f3460;
  padding-top: 20rpx;
  margin-top: 20rpx;
}

.btn-audio-start {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5a5a 100%) !important;
  color: #fff !important;
}

.btn-audio-start[disabled] {
  background: rgba(255, 107, 107, 0.3) !important;
  color: rgba(255, 255, 255, 0.5) !important;
}

.btn-audio-stop {
  background: #444 !important;
  color: #ff6b6b !important;
}

.audio-stream-status {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(255, 107, 107, 0.1);
  border-radius: 10rpx;
  border: 1rpx solid rgba(255, 107, 107, 0.3);
}

.stream-indicator {
  display: flex;
  align-items: center;
  margin-bottom: 10rpx;
}

.stream-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: #ff6b6b;
  margin-right: 10rpx;
  animation: pulse 1s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(0.8); }
}

.stream-text {
  font-size: 26rpx;
  color: #ff6b6b;
}

.stream-stats {
  display: flex;
  justify-content: space-between;
}

.stat-item {
  font-size: 24rpx;
  color: #888;
}

.audio-stream-result {
  margin-top: 15rpx;
  padding: 15rpx;
  background: rgba(0, 255, 136, 0.1);
  border-radius: 10rpx;
  border: 1rpx solid rgba(0, 255, 136, 0.3);
}

.result-title {
  font-size: 26rpx;
  color: #00ff88;
  display: block;
  font-weight: bold;
}

.result-info {
  font-size: 24rpx;
  color: #888;
  display: block;
  margin: 8rpx 0;
}

.decode-status {
  margin-top: 10rpx;
  padding: 10rpx 15rpx;
  background: rgba(0, 217, 255, 0.1);
  border-radius: 8rpx;
}

.decode-text {
  font-size: 24rpx;
  color: #00d9ff;
}

.audio-tip-box {
  margin-top: 10rpx;
  padding: 10rpx;
  background: rgba(255, 165, 0, 0.1);
  border-radius: 8rpx;
  border-left: 4rpx solid #ffa500;
}

.audio-tip {
  font-size: 22rpx;
  color: #ffa500;
  display: block;
  line-height: 1.6;
}

.btn-save {
  background: linear-gradient(135deg, #00ff88 0%, #00cc66 100%) !important;
  color: #000 !important;
  font-weight: bold;
}

.btn-decode {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5a5a 100%) !important;
  color: #fff !important;
  font-weight: bold;
}

.audio-analysis {
  margin-top: 16rpx;
  padding: 16rpx;
  background: rgba(0, 255, 136, 0.1);
  border-radius: 8rpx;
  border-left: 4rpx solid #00ff88;
}

.analysis-text {
  font-size: 24rpx;
  color: #00ff88;
}

.btn-decode {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5a5a 100%) !important;
  color: #fff !important;
  font-weight: bold;
}

.btn-decode {
  background: linear-gradient(135deg, #9b59b6 0%, #8e44ad 100%) !important;
  color: #fff !important;
}

.btn-decode[disabled] {
  background: rgba(155, 89, 182, 0.3) !important;
  color: rgba(255, 255, 255, 0.5) !important;
}

/* 电量按钮样式 */
.btn-battery {
  background: linear-gradient(135deg, #4CAF50 0%, #2E7D32 100%) !important;
  color: #fff !important;
}
</style>
