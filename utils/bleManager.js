/**
 * UniApp BLE 蓝牙管理器
 * 封装 UniApp 蓝牙 API，与 CFDLink 协议集成
 */

// import CFDLink, {
// 	FRAME_TYPE,
// 	ACK_CODE,
// 	MSG_ID
// } from './cfdlink.js';

// import BLEFileTransfer, {
// 	PRIVATE_CMD,
// 	AUDIO_STREAM_CMD,
// 	timestampToFileName
// } from './bleFileTransfer.js';
import CFDLink, {
	FRAME_TYPE,
	ACK_CODE,
	MSG_ID
} from './cfdlink.min.js';

import BLEFileTransfer, {
	PRIVATE_CMD,
	AUDIO_STREAM_CMD,
	timestampToFileName
} from './bleFileTransfer.min.js';

import DFUManager from './dfuManager.min.js';

class BLEManager {
	constructor() {
		// 蓝牙状态
		this.isBluetoothAdapterReady = false;
		this.isScanning = false;

		// 设备列表
		this.devices = [];

		// 连接信息
		this.connectedDeviceId = '';
		this.serviceId = '';
		this.writeCharacteristicId = '';
		this.notifyCharacteristicId = '';

		// CFDLink 协议实例
		this.cfdlink = null;

		// 回调
		this.onDataReceivedCallback = null;
		this.onDeviceFoundCallback = null;
		this.onConnectionStateChangeCallback = null;
		this.onCFDLinkMessageCallback = null;

		// BLE 分包发送配置
		this.mtu = 20; // 默认MTU
		this.sendQueue = [];
		this.isSending = false;

		// 数据接收缓冲
		this.receiveBuffer = [];
		
		// 0x8007 大数据包拼接缓冲区
		this.privateFileBuffer = null;      // 拼接缓冲区
		this.privateFileExpectedLen = 0;    // 期望的总长度
		this.privateFileReceivedLen = 0;    // 已接收的长度
		this.privateFileLastTime = 0;       // 最后接收时间

		// BLE文件传输模块
		this.fileTransfer = null;
		
		// 文件传输回调
		this.onFileListReceivedCallback = null;
		this.onFileInfoReceivedCallback = null;
		this.onFileTransferProgressCallback = null;
		this.onFileTransferCompleteCallback = null;
		this.onFileTransferErrorCallback = null;

		// 服务和特征值UUID配置 (可根据实际设备修改)
		this.targetServiceUUIDs = [
			'0000FFE0-0000-1000-8000-00805F9B34FB', // 常见BLE串口服务
			'6E400001-B5A3-F393-E0A9-E50E24DCCA9E', // Nordic UART Service
			'0000FFF0-0000-1000-8000-00805F9B34FB', // 另一个常见服务
		];

		// 写特征值UUID
		this.targetWriteCharUUIDs = [
			'0000FFE1-0000-1000-8000-00805F9B34FB',
			'6E400002-B5A3-F393-E0A9-E50E24DCCA9E', // Nordic UART RX
			'0000FFF1-0000-1000-8000-00805F9B34FB',
			'0000FFF2-0000-1000-8000-00805F9B34FB',
		];

		// 通知特征值UUID
		this.targetNotifyCharUUIDs = [
			'0000FFE1-0000-1000-8000-00805F9B34FB',
			'6E400003-B5A3-F393-E0A9-E50E24DCCA9E', // Nordic UART TX
			'0000FFF1-0000-1000-8000-00805F9B34FB',
			'0000FFF2-0000-1000-8000-00805F9B34FB',
		];
	}

	/**
	 * 初始化 CFDLink 协议
	 */
	initCFDLink(options = {}) {
		this.cfdlink = new CFDLink({
			chid: options.chid || 1,
			vid: options.vid || 0x0001,
			pid: options.pid || 0x001C,
			onMessage: (msg) => {
				if (this.onCFDLinkMessageCallback) {
					this.onCFDLinkMessageCallback(msg);
				}
			},
			onError: (type, message) => {
				// 忽略校验错误，因为文件传输时数据量大可能会有一些错误
				if (type !== 'CHECK_ERROR' && type !== 'RLEN_ERROR') {
				console.error(`CFDLink Error [${type}]:`, message);
				}
			},
			onHeartbeat: (deviceId, heartbeat) => {
				// 心跳信息只在设备上线时打印一次，后续不再打印
			},
			onDeviceLogin: (deviceId, info) => {
				console.log('设备上线:', deviceId, info);
				if (this.onDeviceLoginCallback) {
					this.onDeviceLoginCallback(deviceId, info);
				}
			},
			onDeviceLogout: (deviceId) => {
				console.log('设备离线:', deviceId);
				if (this.onDeviceLogoutCallback) {
					this.onDeviceLogoutCallback(deviceId);
				}
			},
			sendCallback: (data) => {
				// 自动发送数据的回调（用于ACK等自动响应）
				if (this.connectedDeviceId && this.writeCharacteristicId) {
					this.sendData(data).catch(err => {
						console.error('自动发送数据失败:', err);
					});
				}
			}
		});

		this.cfdlink.init();
		
		// 注册 0x8007 私有文件传输协议处理器
		this.cfdlink.registerHandler(MSG_ID.PRIVATE_FILE_TRANSFER, (msg) => {
			this.handlePrivateFileTransferMessage(msg);
		});
		
		// 注册 0x8008 私有音频流协议处理器
		this.cfdlink.registerHandler(MSG_ID.PRIVATE_AUDIO_STREAM, (msg) => {
			this.handlePrivateAudioStreamMessage(msg);
		});
		
		return this.cfdlink;
	}
	
	/**
	 * 初始化文件传输模块
	 */
	initFileTransfer() {
		if (this.fileTransfer) {
			return this.fileTransfer;
		}
		
		this.fileTransfer = new BLEFileTransfer({
			mtu: this.mtu,
			sendCallback: async (packet) => {
				// 通过 0x8007 消息发送私有协议数据
				return this.sendPrivateFileData(packet);
			},
			onFileListReceived: (fileList) => {
				console.log('[BLEManager] 收到文件列表:', fileList.length, '个文件');
				if (this.onFileListReceivedCallback) {
					this.onFileListReceivedCallback(fileList);
				}
			},
			onFileInfoReceived: (fileInfo) => {
				console.log('[BLEManager] 收到文件信息:', fileInfo);
				if (this.onFileInfoReceivedCallback) {
					this.onFileInfoReceivedCallback(fileInfo);
				}
			},
			onFileTransferProgress: (progress) => {
				if (this.onFileTransferProgressCallback) {
					this.onFileTransferProgressCallback(progress);
				}
			},
			onFileTransferComplete: (result) => {
				console.log('[BLEManager] 文件传输完成:', result.fileName);
				if (this.onFileTransferCompleteCallback) {
					this.onFileTransferCompleteCallback(result);
				}
			},
			onError: (error) => {
				console.error('[BLEManager] 文件传输错误:', error);
				if (this.onFileTransferErrorCallback) {
					this.onFileTransferErrorCallback(error);
				}
			},
			// 音频流回调
			onAudioStreamData: (data) => {
				if (this.onAudioStreamDataCallback) {
					this.onAudioStreamDataCallback(data);
				}
			},
			onAudioStreamStart: () => {
				console.log('[BLEManager] 音频流已开启');
				if (this.onAudioStreamStartCallback) {
					this.onAudioStreamStartCallback();
				}
			},
			onAudioStreamStop: (info) => {
				console.log('[BLEManager] 音频流已停止, 总接收:', info.totalBytes, 'bytes');
				if (this.onAudioStreamStopCallback) {
					this.onAudioStreamStopCallback(info);
				}
			}
		});
		
		return this.fileTransfer;
	}
	
	/**
	 * 处理 0x8007 私有文件传输消息
	 */
	handlePrivateFileTransferMessage(msg) {
		if (!msg.payload || msg.payload.length === 0) {
			return;
		}
		
		// 初始化文件传输模块
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		// 将 payload 传递给文件传输模块处理
		this.fileTransfer.handleReceivedData(msg.payload);
	}
	
	/**
	 * 处理 0x8008 私有音频流消息
	 */
	handlePrivateAudioStreamMessage(msg) {
		if (!msg.payload || msg.payload.length === 0) {
			return;
		}
		
		// 初始化文件传输模块 (音频流功能也在这个模块中)
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		console.log('[BLEManager] 收到音频流数据:', this.bufferToHex(msg.payload));
		
		// 音频流数据格式: cmd(1) + len(2) + data(len)
		// 直接传递给音频流处理
		this.fileTransfer.handleAudioStreamPacket(msg.payload);
	}
	
	/**
	 * 发送私有文件传输数据 (通过 0x8007)
	 * @param {Uint8Array} data - 私有协议数据
	 * @param {Object} targetId - 可选的目标设备ID
	 */
	async sendPrivateFileData(data, targetId = null) {
		if (!this.cfdlink) {
			throw new Error('CFDLink未初始化');
		}
		
		// 获取目标设备ID
		if (!targetId) {
			const devices = this.getCFDLinkDevices();
			targetId = devices.length > 0 ? devices[0].id : { vid: 2, pid: 28, chid: 1 };
		}
		
		console.log('[BLEManager] 发送私有文件数据到设备:', targetId);
		console.log('[BLEManager] 私有数据:', this.bufferToHex(data));
		
		// 构建 0x8007 消息
		const msg = this.cfdlink.buildMessage({
			type: FRAME_TYPE.REQ,
			dst: targetId,
			msid: MSG_ID.PRIVATE_FILE_TRANSFER,
			payload: data
		});
		
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 初始化蓝牙适配器
	 */
	initBluetoothAdapter() {
		return new Promise((resolve, reject) => {
			uni.openBluetoothAdapter({
				success: (res) => {
					console.log('蓝牙适配器初始化成功', res);
					this.isBluetoothAdapterReady = true;

					// 监听蓝牙适配器状态变化
					uni.onBluetoothAdapterStateChange((state) => {
						console.log('蓝牙适配器状态变化', state);
						this.isBluetoothAdapterReady = state.available;
						if (!state.available) {
							this.stopDeviceDiscovery();
						}
					});

					// 监听BLE连接状态变化
					uni.onBLEConnectionStateChange((res) => {
						console.log('BLE连接状态变化', res);
						if (!res.connected && res.deviceId === this.connectedDeviceId) {
							this.handleDisconnect();
						}
						if (this.onConnectionStateChangeCallback) {
							this.onConnectionStateChangeCallback(res);
						}
					});

					resolve(res);
				},
				fail: (err) => {
					console.error('蓝牙适配器初始化失败', err);
					this.isBluetoothAdapterReady = false;
					reject(err);
				}
			});
		});
	}

	/**
	 * 关闭蓝牙适配器
	 */
	closeBluetoothAdapter() {
		return new Promise((resolve, reject) => {
			uni.closeBluetoothAdapter({
				success: (res) => {
					console.log('蓝牙适配器已关闭', res);
					this.isBluetoothAdapterReady = false;
					resolve(res);
				},
				fail: (err) => {
					console.error('关闭蓝牙适配器失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 获取蓝牙适配器状态
	 */
	getBluetoothAdapterState() {
		return new Promise((resolve, reject) => {
			uni.getBluetoothAdapterState({
				success: (res) => {
					this.isBluetoothAdapterReady = res.available;
					resolve(res);
				},
				fail: reject
			});
		});
	}

	/**
	 * 开始搜索蓝牙设备
	 */
	startDeviceDiscovery(options = {}) {
		return new Promise((resolve, reject) => {
			if (!this.isBluetoothAdapterReady) {
				reject(new Error('蓝牙适配器未准备好'));
				return;
			}

			this.devices = [];
			this.isScanning = true;

			const discoveryOptions = {
				allowDuplicatesKey: options.allowDuplicates || false,
				interval: options.interval || 0,
				success: (res) => {
					console.log('开始搜索蓝牙设备', res);

					// 监听发现设备
					uni.onBluetoothDeviceFound((result) => {
						result.devices.forEach(device => {
							// 过滤无名设备
							if (options.filterNoName && !device.name && !device
								.localName) {
								return;
							}

							// 检查是否已存在
							const existingIndex = this.devices.findIndex(d => d
								.deviceId === device.deviceId);
							if (existingIndex === -1) {
								// 解析广播数据
								device.parsedAdvertisData = this.parseAdvertisData(
									device.advertisData);
								this.devices.push(device);

								if (this.onDeviceFoundCallback) {
									this.onDeviceFoundCallback(device);
								}
							} else {
								// 更新RSSI
								this.devices[existingIndex].RSSI = device.RSSI;
							}
						});
					});

					resolve(res);
				},
				fail: (err) => {
					console.error('开始搜索蓝牙设备失败', err);
					this.isScanning = false;
					reject(err);
				}
			};

			// 如果指定了服务UUID，添加到搜索参数
			if (options.services && options.services.length > 0) {
				discoveryOptions.services = options.services;
			}

			uni.startBluetoothDevicesDiscovery(discoveryOptions);
		});
	}

	/**
	 * 停止搜索蓝牙设备
	 */
	stopDeviceDiscovery() {
		return new Promise((resolve, reject) => {
			this.isScanning = false;
			uni.stopBluetoothDevicesDiscovery({
				success: (res) => {
					console.log('停止搜索蓝牙设备', res);
					resolve(res);
				},
				fail: (err) => {
					console.error('停止搜索蓝牙设备失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 获取已发现的设备列表
	 */
	getDiscoveredDevices() {
		return new Promise((resolve, reject) => {
			uni.getBluetoothDevices({
				success: (res) => {
					this.devices = res.devices;
					resolve(res.devices);
				},
				fail: reject
			});
		});
	}

	/**
	 * 连接蓝牙设备
	 */
	connect(deviceId, options = {}) {
		return new Promise((resolve, reject) => {
			console.log('正在连接设备:', deviceId);

			uni.createBLEConnection({
				deviceId: deviceId,
				timeout: options.timeout || 10000,
				success: async (res) => {
					console.log('连接成功', res);
					this.connectedDeviceId = deviceId;
					this.stopDeviceDiscovery();

					try {
						// 获取MTU (仅安卓支持)
						await this.setBLEMTU(deviceId, 512).catch(() => {
							console.log('设置MTU失败，使用默认值');
						});

						// 延迟获取服务，某些设备需要
						await this.delay(500);

						// 获取服务
						await this.getBLEDeviceServices(deviceId);

						// 初始化CFDLink
						if (!this.cfdlink) {
							this.initCFDLink(options.cfdlinkOptions || {});
						}

						// 启动心跳
						if (options.enableHeartbeat !== false) {
							this.startHeartbeat();
						}

						resolve(res);
					} catch (e) {
						console.error('连接后初始化失败', e);
						await this.disconnect();
						reject(e);
					}
				},
				fail: (err) => {
					console.error('连接失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 断开蓝牙设备连接
	 */
	disconnect() {
		return new Promise((resolve, reject) => {
			if (!this.connectedDeviceId) {
				resolve();
				return;
			}

			this.stopHeartbeat();

			uni.closeBLEConnection({
				deviceId: this.connectedDeviceId,
				success: (res) => {
					console.log('断开连接成功', res);
					this.handleDisconnect();
					resolve(res);
				},
				fail: (err) => {
					console.error('断开连接失败', err);
					this.handleDisconnect();
					reject(err);
				}
			});
		});
	}

	/**
	 * 处理断开连接
	 */
	handleDisconnect() {
		this.connectedDeviceId = '';
		this.serviceId = '';
		this.writeCharacteristicId = '';
		this.notifyCharacteristicId = '';
		this.sendQueue = [];
		this.isSending = false;
		this.receiveBuffer = [];
		this.stopHeartbeat();
	}

	/**
	 * 设置MTU
	 */
	setBLEMTU(deviceId, mtu) {
		return new Promise((resolve, reject) => {
			// #ifdef APP-PLUS || MP-WEIXIN
			// 微信小程序需要延迟设置MTU
			setTimeout(() => {
			uni.setBLEMTU({
				deviceId: deviceId,
				mtu: mtu,
				success: (res) => {
					console.log('设置MTU成功:', res);
					this.mtu = res.mtu || mtu;
						// 同步更新文件传输模块的MTU
						if (this.fileTransfer) {
							this.fileTransfer.setMTU(this.mtu);
						}
					resolve(res);
				},
				fail: (err) => {
					console.log('设置MTU失败:', err);
						// 失败时使用较大的默认值（很多设备支持更大的MTU）
						this.mtu = 180; // 你说的MTU是180
						console.log('使用默认MTU:', this.mtu);
						resolve({ mtu: this.mtu });
				}
			});
			}, 500); // 延迟500ms再设置MTU
			// #endif
			// #ifndef APP-PLUS || MP-WEIXIN
			this.mtu = 180;
			resolve({
				mtu: this.mtu
			});
			// #endif
		});
	}

	/**
	 * 获取蓝牙设备服务
	 */
	getBLEDeviceServices(deviceId) {
		return new Promise((resolve, reject) => {
			uni.getBLEDeviceServices({
				deviceId: deviceId,
				success: async (res) => {
					console.log('设备服务列表:', res.services);

					// 查找目标服务
					let foundService = null;
					for (const service of res.services) {
						const uuid = service.uuid.toUpperCase();
						for (const targetUUID of this.targetServiceUUIDs) {
							if (uuid.includes(targetUUID.toUpperCase().replace(/-/g, '')
									.substring(4, 8))) {
								foundService = service;
								break;
							}
						}
						if (foundService) break;
					}

					// 如果没找到目标服务，使用第一个主服务
					if (!foundService && res.services.length > 0) {
						foundService = res.services.find(s => s.isPrimary) || res.services[0];
					}

					if (foundService) {
						this.serviceId = foundService.uuid;
						console.log('使用服务:', this.serviceId);

						try {
							await this.getBLEDeviceCharacteristics(deviceId, this.serviceId);
							resolve(res);
						} catch (e) {
							reject(e);
						}
					} else {
						reject(new Error('未找到可用的BLE服务'));
					}
				},
				fail: (err) => {
					console.error('获取服务失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 获取蓝牙设备特征值
	 */
	getBLEDeviceCharacteristics(deviceId, serviceId) {
		return new Promise((resolve, reject) => {
			uni.getBLEDeviceCharacteristics({
				deviceId: deviceId,
				serviceId: serviceId,
				success: async (res) => {
					console.log('设备特征值列表:', res.characteristics);

					// 查找写特征值
					let writeChar = null;
					for (const char of res.characteristics) {
						if (char.properties.write || char.properties.writeNoResponse) {
							const uuid = char.uuid.toUpperCase();
							// 优先匹配目标UUID
							for (const targetUUID of this.targetWriteCharUUIDs) {
								if (uuid.includes(targetUUID.toUpperCase().replace(/-/g, '')
										.substring(4, 8))) {
									writeChar = char;
									break;
								}
							}
							if (!writeChar) {
								writeChar = char;
							}
							break;
						}
					}

					// 查找通知特征值
					let notifyChar = null;
					for (const char of res.characteristics) {
						if (char.properties.notify || char.properties.indicate) {
							const uuid = char.uuid.toUpperCase();
							for (const targetUUID of this.targetNotifyCharUUIDs) {
								if (uuid.includes(targetUUID.toUpperCase().replace(/-/g, '')
										.substring(4, 8))) {
									notifyChar = char;
									break;
								}
							}
							if (!notifyChar) {
								notifyChar = char;
							}
							break;
						}
					}

					if (!writeChar) {
						reject(new Error('未找到写特征值'));
						return;
					}

					this.writeCharacteristicId = writeChar.uuid;
					console.log('写特征值:', this.writeCharacteristicId);

					if (notifyChar) {
						this.notifyCharacteristicId = notifyChar.uuid;
						console.log('通知特征值:', this.notifyCharacteristicId);

						try {
							await this.enableNotify(deviceId, serviceId, notifyChar.uuid);
							resolve(res);
						} catch (e) {
							reject(e);
						}
					} else {
						console.warn('未找到通知特征值，将无法接收数据');
						resolve(res);
					}
				},
				fail: (err) => {
					console.error('获取特征值失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 启用通知
	 */
	enableNotify(deviceId, serviceId, characteristicId) {
		return new Promise((resolve, reject) => {
			uni.notifyBLECharacteristicValueChange({
				deviceId: deviceId,
				serviceId: serviceId,
				characteristicId: characteristicId,
				state: true,
				success: (res) => {
					console.log('启用通知成功', res);

					// 监听特征值变化
					uni.onBLECharacteristicValueChange((characteristic) => {
						this.handleReceivedData(characteristic.value);
					});

					resolve(res);
				},
				fail: (err) => {
					console.error('启用通知失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 处理接收到的数据
	 */
	handleReceivedData(value) {
		const data = new Uint8Array(value);
		const now = Date.now();

		// 原始数据回调
		if (this.onDataReceivedCallback) {
			this.onDataReceivedCallback(value);
		}

		// ========== 0x8007 大数据包自定义拼接逻辑 (必须最先处理！) ==========
		// 检查是否正在拼接 0x8007 数据 (后续BLE包可能以任何字节开头)
		if (this.privateFileBuffer && this.privateFileReceivedLen < this.privateFileExpectedLen) {
			// 检查超时 (2秒)
			if (now - this.privateFileLastTime > 2000) {
				console.warn('[BLEManager] 0x8007拼接超时，丢弃已收数据:', this.privateFileReceivedLen, '/', this.privateFileExpectedLen);
				this.privateFileBuffer = null;
				this.privateFileExpectedLen = 0;
				this.privateFileReceivedLen = 0;
				// 继续处理当前数据（可能是新帧的开头）
			} else {
				// 继续拼接
				const remaining = this.privateFileExpectedLen - this.privateFileReceivedLen;
				const copyLen = Math.min(data.length, remaining);
				this.privateFileBuffer.set(data.subarray(0, copyLen), this.privateFileReceivedLen);
				this.privateFileReceivedLen += copyLen;
				this.privateFileLastTime = now;
				
				// 检查是否拼接完成
				if (this.privateFileReceivedLen >= this.privateFileExpectedLen) {
					console.log('[BLEManager] <<<0x8007大包完成>>> 总长=' + this.privateFileExpectedLen);
					// 提取 payload 直接传给 fileTransfer
					const frameLen = this.privateFileBuffer[2] | (this.privateFileBuffer[3] << 8);
					const payload = this.privateFileBuffer.subarray(16, 16 + frameLen);
					
					if (this.fileTransfer) {
						this.fileTransfer.handleReceivedData(payload);
					} else {
						this.initFileTransfer();
						this.fileTransfer.handleReceivedData(payload);
					}
					
					// 清理缓冲区
					this.privateFileBuffer = null;
					this.privateFileExpectedLen = 0;
					this.privateFileReceivedLen = 0;
					
					// 如果还有剩余数据，继续处理
					if (copyLen < data.length) {
						this.handleReceivedData(data.subarray(copyLen).buffer);
					}
				}
				return; // 正在拼接，不走其他处理
			}
		}
		
		// 检查是否是 0x8007 私有文件传输消息的开头
		const isPrivateFileStart = data.length >= 16 && data[0] === 0x55 && data[14] === 0x07 && data[15] === 0x80;
		
		if (isPrivateFileStart) {
			const frameLen = data[2] | (data[3] << 8);
			const totalLen = 16 + frameLen + 1; // 头16字节 + payload + 校验1字节
			
			// 只有大数据包才需要拼接 (小于200字节的走正常CFDLink解析)
			if (totalLen > 200 && data.length < totalLen) {
				// 开始新的拼接
				this.privateFileBuffer = new Uint8Array(totalLen);
				this.privateFileBuffer.set(data, 0);
				this.privateFileExpectedLen = totalLen;
				this.privateFileReceivedLen = data.length;
				this.privateFileLastTime = now;
				console.log('[BLEManager] <<<0x8007大包开始>>> 帧长=' + frameLen + ', 总长=' + totalLen + ', 已收=' + data.length);
				return; // 等待后续数据
			}
			// 小数据包或一次性收完，走正常CFDLink解析
		}
		// ========== 0x8007 拼接逻辑结束 ==========

		// 检查是否是私有协议数据 (包头 0xAA)
		// 设备可能直接返回私有协议数据，不包装在CFDLink帧中
		if (data.length > 0 && data[0] === 0xAA) {
			if (this.fileTransfer) {
				this.fileTransfer.handleReceivedData(data);
			} else {
				this.initFileTransfer();
				this.fileTransfer.handleReceivedData(data);
			}
			return;
		}

		// 使用CFDLink解析 (小数据包或非0x8007消息)
		if (this.cfdlink) {
			this.cfdlink.parseData(data);
		}
	}

	/**
	 * 写入数据 (自动分包)
	 */
	writeBLECharacteristicValue(value) {
		return new Promise(async (resolve, reject) => {
			if (!this.connectedDeviceId || !this.serviceId || !this.writeCharacteristicId) {
				reject(new Error('蓝牙未连接或特征值未就绪'));
				return;
			}

			try {
				const data = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(
					value);
				const packetSize = this.mtu - 3; // MTU减去ATT协议头

				// 分包发送
				for (let i = 0; i < data.length; i += packetSize) {
					const chunk = data.slice(i, Math.min(i + packetSize, data.length));
					await this.writeChunk(chunk.buffer);

				// 包间延迟 (激进设置: 5ms)
					if (i + packetSize < data.length) {
					await this.delay(5);
					}
				}

				resolve();
			} catch (e) {
				reject(e);
			}
		});
	}

	/**
	 * 写入单个数据包
	 */
	writeChunk(buffer) {
		return new Promise((resolve, reject) => {
			uni.writeBLECharacteristicValue({
				deviceId: this.connectedDeviceId,
				serviceId: this.serviceId,
				characteristicId: this.writeCharacteristicId,
				value: buffer,
				success: (res) => {
					resolve(res);
				},
				fail: (err) => {
					console.error('写入失败', err);
					reject(err);
				}
			});
		});
	}

	/**
	 * 发送CFDLink消息
	 * @param {ArrayBuffer|Uint8Array} messageBuffer 消息数据
	 * @param {boolean} silent 是否静默发送（不打印日志）
	 */
	sendCFDLinkMessage(messageBuffer, silent = false) {
		if (!messageBuffer) {
			return Promise.reject(new Error('消息为空'));
		}

		const data = messageBuffer instanceof ArrayBuffer ? messageBuffer : messageBuffer.buffer || messageBuffer;
		if (!silent) {
			console.log('发送CFDLink消息:', this.bufferToHex(new Uint8Array(data)));
		}

		return this.writeBLECharacteristicValue(data);
	}

	/**
	 * 启动心跳
	 */
	startHeartbeat() {
		if (!this.cfdlink) return;

		this.cfdlink.startHeartbeat((data) => {
			if (this.connectedDeviceId) {
				// 心跳消息静默发送，不打印日志
				this.sendCFDLinkMessage(data, true).catch(err => {
					console.error('发送心跳失败:', err);
				});
			}
		});
	}

	/**
	 * 停止心跳
	 */
	stopHeartbeat() {
		if (this.cfdlink) {
			this.cfdlink.stopHeartbeat();
		}
	}

	// ==================== CFDLink 便捷方法 ====================

	/**
	 * 获取设备名
	 */
	async getDeviceName(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.getDeviceName(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取设备版本
	 */
	async getDeviceVersion(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.getDeviceVersion(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取设备SN
	 */
	async getDeviceSN(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.getDeviceSN(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 同步时间
	 */
	async syncTime(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.syncTime(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 发送透传数据
	 */
	async sendAnything(targetId, data) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sendAnything(targetId, data);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取简洁属性
	 */
	async getSAttribute(targetId, attId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sattribute.get(targetId, attId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 设置简洁属性
	 */
	async setSAttribute(targetId, attId, data) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sattribute.set(targetId, attId, data);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 批量获取简洁属性
	 */
	async getSAttributeAll(targetId, ids = []) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sattribute.getAll(targetId, ids);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 订阅简洁属性
	 */
	async subscribeSAttribute(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sattribute.subscribe(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 取消订阅简洁属性
	 */
	async unsubscribeSAttribute(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.sattribute.unsubscribe(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取属性项
	 */
	async getAttributeItem(targetId, path) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.attribute.getItem(targetId, path);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 设置属性值
	 */
	async setAttributeValue(targetId, path, value) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.attribute.setValue(targetId, path, value);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取属性值
	 */
	async getAttributeValue(targetId, path) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.attribute.getValue(targetId, path);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 进入Bootloader
	 */
	async enterBootloader(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.file.bootload(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 开始固件升级
	 * @param targetId - 目标设备ID
	 * @param fileData - 固件文件数据 (Uint8Array)
	 * @param options - 选项 { fileName, onProgress, onStateChange, onComplete, onError }
	 */
	async startFirmwareUpgrade(targetId, fileData, options = {}) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		
		// 创建 DFU 管理器
		const dfuManager = new DFUManager(this);
		
		// 设置回调
		dfuManager.onProgress = options.onProgress || null;
		dfuManager.onStateChange = options.onStateChange || null;
		dfuManager.onComplete = options.onComplete || null;
		dfuManager.onError = options.onError || null;
		
		// 开始升级
		await dfuManager.startUpgrade(targetId, fileData, options.fileName || 'update.dfu');
		
		return dfuManager;
	}

	/**
	 * 获取设备别名
	 */
	async getDeviceAlias(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.getDeviceAlias(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 设置设备别名
	 */
	async setDeviceAlias(targetId, alias) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.setDeviceAlias(targetId, alias);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取设备信息
	 */
	async getDeviceInfo(targetId) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.getDeviceInfo(targetId);
		return this.sendCFDLinkMessage(msg);
	}

	/**
	 * 获取文件列表
	 * @param targetId - 目标设备ID
	 * @param dir - 目录路径
	 * @param type - 类型 (0: 普通)
	 */
	async getFileList(targetId, dir = '/', type = 0) {
		if (!this.cfdlink) throw new Error('CFDLink未初始化');
		const msg = this.cfdlink.file.getFileList(targetId, dir, type);
		return this.sendCFDLinkMessage(msg);
	}
	
	// ==================== 录音文件传输方法 (私有协议 0x8007) ====================
	
	/**
	 * 获取录音文件列表 (私有协议)
	 * @param {number} maxCount - 最大文件数量 (默认20)
	 * @param {boolean} directSend - 是否直接发送（不包装在CFDLink帧中）
	 */
	async getRecordingFileList(maxCount = 20, directSend = false) {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		const packet = this.fileTransfer.getFileList(maxCount);
		
		if (directSend) {
			// 直接发送私有协议数据，不包装在CFDLink帧中
			console.log('[BLEManager] 直接发送私有协议数据:', this.bufferToHex(packet));
			return this.writeBLECharacteristicValue(packet.buffer);
		} else {
			// 包装在 0x8007 CFDLink 帧中发送
			return this.sendPrivateFileData(packet);
		}
	}
	
	/**
	 * 请求录音文件信息 (私有协议 0x81)
	 * @param {number} fileTimestamp - 文件时间戳
	 */
	async requestRecordingFileInfo(fileTimestamp) {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		const packet = this.fileTransfer.requestFileInfo(fileTimestamp);
		return this.sendPrivateFileData(packet);
	}
	
	/**
	 * 开始下载录音文件 (私有协议)
	 * @param {number} fileTimestamp - 文件时间戳
	 * @param {number} startSeq - 起始序号 (默认0)
	 */
	async startRecordingFileDownload(fileTimestamp, startSeq = 0) {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
			const packet = this.fileTransfer.startFileTransfer(fileTimestamp, startSeq);
			return this.sendPrivateFileData(packet);
	}
	
	/**
	 * 请求补发数据包 (私有协议)
	 * @param {number} packetSeq - 包序号
	 */
	async requestResendPacket(packetSeq) {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		const packet = this.fileTransfer.requestResend(packetSeq);
		return this.sendPrivateFileData(packet);
	}
	
	/**
	 * 确认文件接收完成 (私有协议)
	 * @param {number} fileTimestamp - 文件时间戳
	 */
	async confirmRecordingFileReceived(fileTimestamp) {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		const packet = this.fileTransfer.confirmFileReceived(fileTimestamp);
		return this.sendPrivateFileData(packet);
	}
	
	/**
	 * 重置文件传输状态
	 */
	resetFileTransfer() {
		if (this.fileTransfer) {
			this.fileTransfer.reset();
		}
	}
	
	/**
	 * 获取文件传输进度
	 */
	getFileTransferProgress() {
		if (!this.fileTransfer) {
			return null;
		}
		return this.fileTransfer.getProgress();
	}
	
	// ==================== 实时音频流方法 (私有协议 0x8008) ====================
	
	/**
	 * 开始实时音频流
	 * 发送命令 0x70，data = 1 开启音频流传输
	 */
	async startAudioStream() {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		console.log('[BLEManager] 请求开启音频流');
		const packet = this.fileTransfer.startAudioStream();
		return this.sendPrivateAudioData(packet);
	}
	
	/**
	 * 停止实时音频流
	 * 发送命令 0x70，data = 0 停止音频流传输
	 */
	async stopAudioStream() {
		if (!this.fileTransfer) {
			this.initFileTransfer();
		}
		
		console.log('[BLEManager] 请求停止音频流');
		const packet = this.fileTransfer.stopAudioStream();
		return this.sendPrivateAudioData(packet);
	}
	
	/**
	 * 发送私有音频流数据 (通过 0x8008)
	 * @param {Uint8Array} data - 私有协议数据
	 * @param {Object} targetId - 可选的目标设备ID
	 */
	async sendPrivateAudioData(data, targetId = null) {
		if (!this.cfdlink) {
			throw new Error('CFDLink未初始化');
		}
		
		// 获取目标设备ID
		if (!targetId) {
			const devices = this.getCFDLinkDevices();
			targetId = devices.length > 0 ? devices[0].id : { vid: 2, pid: 28, chid: 1 };
		}
		
		console.log('[BLEManager] 发送音频流命令到设备:', targetId);
		console.log('[BLEManager] 音频流数据:', this.bufferToHex(data));
		
		// 构建 0x8008 消息
		const msg = this.cfdlink.buildMessage({
			type: FRAME_TYPE.REQ,
			dst: targetId,
			msid: MSG_ID.PRIVATE_AUDIO_STREAM,
			payload: data
		});
		
		return this.sendCFDLinkMessage(msg);
	}
	
	/**
	 * 获取音频流缓冲区数据
	 * @returns {Uint8Array} 合并后的音频数据
	 */
	getAudioStreamData() {
		if (!this.fileTransfer) {
			return new Uint8Array(0);
		}
		return this.fileTransfer.getAudioStreamData();
	}
	
	/**
	 * 清空音频流缓冲区
	 */
	clearAudioStreamBuffer() {
		if (this.fileTransfer) {
			this.fileTransfer.clearAudioStreamBuffer();
		}
	}
	
	/**
	 * 检查音频流是否活跃
	 * @returns {boolean} 是否活跃
	 */
	isAudioStreamActive() {
		if (!this.fileTransfer) {
			return false;
		}
		return this.fileTransfer.isAudioStreamActive();
	}
	
	/**
	 * 手动完成文件传输
	 */
	manualCompleteFileTransfer() {
		if (this.fileTransfer) {
			this.fileTransfer.manualCompleteTransfer();
		}
	}

	// ==================== 回调设置 ====================

	/**
	 * 设置原始数据接收回调
	 */
	onDataReceived(callback) {
		this.onDataReceivedCallback = callback;
	}

	/**
	 * 设置设备发现回调
	 */
	onDeviceFound(callback) {
		this.onDeviceFoundCallback = callback;
	}

	/**
	 * 设置连接状态变化回调
	 */
	onConnectionStateChange(callback) {
		this.onConnectionStateChangeCallback = callback;
	}

	/**
	 * 设置CFDLink消息回调
	 */
	onCFDLinkMessage(callback) {
		this.onCFDLinkMessageCallback = callback;
	}

	/**
	 * 设置设备上线回调
	 */
	onDeviceLogin(callback) {
		this.onDeviceLoginCallback = callback;
	}

	/**
	 * 设置设备离线回调
	 */
	onDeviceLogout(callback) {
		this.onDeviceLogoutCallback = callback;
	}
	
	/**
	 * 设置文件列表接收回调
	 */
	onFileListReceived(callback) {
		this.onFileListReceivedCallback = callback;
	}
	
	/**
	 * 设置文件信息接收回调
	 */
	onFileInfoReceived(callback) {
		this.onFileInfoReceivedCallback = callback;
	}
	
	/**
	 * 设置文件传输进度回调
	 */
	onFileTransferProgress(callback) {
		this.onFileTransferProgressCallback = callback;
	}
	
	/**
	 * 设置文件传输完成回调
	 */
	onFileTransferComplete(callback) {
		this.onFileTransferCompleteCallback = callback;
	}
	
	/**
	 * 设置文件传输错误回调
	 */
	onFileTransferError(callback) {
		this.onFileTransferErrorCallback = callback;
	}

	// ==================== 工具方法 ====================

	/**
	 * 延迟
	 */
	delay(ms) {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	/**
	 * Buffer转Hex字符串
	 */
	bufferToHex(buffer) {
		const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
		return Array.from(bytes)
			.map(b => b.toString(16).padStart(2, '0'))
			.join(' ');
	}

	/**
	 * Hex字符串转Buffer
	 */
	hexToBuffer(hex) {
		const cleanHex = hex.replace(/\s+/g, '');
		const bytes = new Uint8Array(cleanHex.length / 2);
		for (let i = 0; i < bytes.length; i++) {
			bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
		}
		return bytes.buffer;
	}

	/**
	 * 解析广播数据
	 */
	parseAdvertisData(advertisData) {
		if (!advertisData) return null;

		const result = {};
		const data = new Uint8Array(advertisData);
		let i = 0;

		while (i < data.length) {
			const len = data[i];
			if (len === 0 || i + len >= data.length) break;

			const type = data[i + 1];
			const value = data.slice(i + 2, i + 1 + len);

			switch (type) {
				case 0x01: // Flags
					result.flags = value[0];
					break;
				case 0x02: // 16-bit UUID (部分)
				case 0x03: // 16-bit UUID (完整)
					result.serviceUUIDs16 = result.serviceUUIDs16 || [];
					for (let j = 0; j < value.length; j += 2) {
						const uuid = ((value[j + 1] << 8) | value[j]).toString(16).padStart(4, '0');
						result.serviceUUIDs16.push(uuid);
					}
					break;
				case 0x06: // 128-bit UUID (部分)
				case 0x07: // 128-bit UUID (完整)
					result.serviceUUIDs128 = result.serviceUUIDs128 || [];
					if (value.length >= 16) {
						const uuid = Array.from(value.slice(0, 16).reverse())
							.map(b => b.toString(16).padStart(2, '0'))
							.join('');
						result.serviceUUIDs128.push(uuid);
					}
					break;
				case 0x08: // 短名称
				case 0x09: // 完整名称
					result.localName = String.fromCharCode.apply(null, value);
					break;
				case 0xFF: // 厂商数据
					result.manufacturerData = value;
					break;
			}

			i += len + 1;
		}

		return result;
	}

	/**
	 * 获取连接状态
	 */
	isConnected() {
		return !!this.connectedDeviceId;
	}

	/**
	 * 获取CFDLink实例
	 */
	getCFDLink() {
		return this.cfdlink;
	}

	/**
	 * 获取CFDLink设备列表
	 */
	getCFDLinkDevices() {
		if (!this.cfdlink) return [];
		return this.cfdlink.getDeviceList();
	}
}

// 创建单例
const bleManager = new BLEManager();

export {
	BLEManager,
	bleManager
};
export default bleManager;