const si = require('systeminformation');

class SystemMonitor {
    constructor() {
        this.previousNetStats = null;
        this.previousDiskIO = null;
    }

    async getCpuData() {
        try {
            const [load, speed, temp] = await Promise.all([
                si.currentLoad(),
                si.cpuCurrentSpeed(),
                si.cpuTemperature()
            ]);

            return {
                usage: Math.round(load.currentLoad * 100) / 100,
                cores: load.cpus.map((core, i) => ({
                    id: i,
                    usage: Math.round(core.load * 100) / 100
                })),
                speed: speed.avg || speed.min || 0,
                speedMin: speed.min || 0,
                speedMax: speed.max || 0,
                temperature: temp.main || null,
                temperatureMax: temp.max || null,
                cores_temp: temp.cores || []
            };
        } catch (error) {
            console.error('CPU data error:', error);
            return { usage: 0, cores: [], speed: 0, temperature: null };
        }
    }

    async getMemoryData() {
        try {
            const mem = await si.mem();

            return {
                total: mem.total,
                used: mem.used,
                free: mem.free,
                available: mem.available,
                usage: Math.round((mem.used / mem.total) * 10000) / 100,
                swapTotal: mem.swaptotal,
                swapUsed: mem.swapused,
                swapFree: mem.swapfree
            };
        } catch (error) {
            console.error('Memory data error:', error);
            return { total: 0, used: 0, free: 0, usage: 0 };
        }
    }

    async getDiskData() {
        try {
            const [fsSize, diskIO] = await Promise.all([
                si.fsSize(),
                si.disksIO()
            ]);

            // 디스크 I/O 속도 계산
            let readSpeed = 0;
            let writeSpeed = 0;

            if (this.previousDiskIO && diskIO) {
                const timeDiff = 1; // 1초 간격
                readSpeed = (diskIO.rIO_sec || 0);
                writeSpeed = (diskIO.wIO_sec || 0);
            }
            this.previousDiskIO = diskIO;

            const disks = fsSize.map(disk => ({
                fs: disk.fs,
                mount: disk.mount,
                type: disk.type,
                size: disk.size,
                used: disk.used,
                available: disk.available,
                usage: Math.round(disk.use * 100) / 100
            }));

            return {
                disks,
                io: {
                    readSpeed,
                    writeSpeed,
                    readTotal: diskIO ? diskIO.rIO : 0,
                    writeTotal: diskIO ? diskIO.wIO : 0
                }
            };
        } catch (error) {
            console.error('Disk data error:', error);
            return { disks: [], io: { readSpeed: 0, writeSpeed: 0 } };
        }
    }

    async getNetworkData() {
        try {
            const [interfaces, stats] = await Promise.all([
                si.networkInterfaces(),
                si.networkStats()
            ]);

            // 네트워크 속도 계산
            let rxSpeed = 0;
            let txSpeed = 0;
            let rxTotal = 0;
            let txTotal = 0;

            if (stats && stats.length > 0) {
                // 메인 인터페이스 데이터 합산
                stats.forEach(iface => {
                    rxSpeed += iface.rx_sec || 0;
                    txSpeed += iface.tx_sec || 0;
                    rxTotal += iface.rx_bytes || 0;
                    txTotal += iface.tx_bytes || 0;
                });
            }

            const activeInterfaces = interfaces.filter(iface =>
                iface.operstate === 'up' && !iface.internal
            );

            return {
                interfaces: activeInterfaces.map(iface => ({
                    name: iface.iface,
                    ip4: iface.ip4,
                    ip6: iface.ip6,
                    mac: iface.mac,
                    type: iface.type,
                    speed: iface.speed
                })),
                traffic: {
                    rxSpeed,
                    txSpeed,
                    rxTotal,
                    txTotal
                }
            };
        } catch (error) {
            console.error('Network data error:', error);
            return { interfaces: [], traffic: { rxSpeed: 0, txSpeed: 0 } };
        }
    }

    async getProcessData() {
        try {
            const processes = await si.processes();

            // CPU 사용량 상위 5개 프로세스
            const topCpu = processes.list
                .sort((a, b) => b.cpu - a.cpu)
                .slice(0, 5)
                .map(p => ({
                    name: p.name,
                    pid: p.pid,
                    cpu: Math.round(p.cpu * 100) / 100,
                    mem: Math.round(p.mem * 100) / 100
                }));

            // 메모리 사용량 상위 5개 프로세스
            const topMem = processes.list
                .sort((a, b) => b.mem - a.mem)
                .slice(0, 5)
                .map(p => ({
                    name: p.name,
                    pid: p.pid,
                    cpu: Math.round(p.cpu * 100) / 100,
                    mem: Math.round(p.mem * 100) / 100
                }));

            return {
                total: processes.all,
                running: processes.running,
                blocked: processes.blocked,
                sleeping: processes.sleeping,
                topCpu,
                topMem
            };
        } catch (error) {
            console.error('Process data error:', error);
            return { total: 0, running: 0, topCpu: [], topMem: [] };
        }
    }

    async getAllData() {
        const [cpu, memory, disk, network, processes] = await Promise.all([
            this.getCpuData(),
            this.getMemoryData(),
            this.getDiskData(),
            this.getNetworkData(),
            this.getProcessData()
        ]);

        return { cpu, memory, disk, network, processes };
    }

    async getStaticData() {
        try {
            const [system, cpu, mem, os, graphics] = await Promise.all([
                si.system(),
                si.cpu(),
                si.memLayout(),
                si.osInfo(),
                si.graphics()
            ]);

            return {
                system: {
                    manufacturer: system.manufacturer,
                    model: system.model,
                    version: system.version
                },
                cpu: {
                    manufacturer: cpu.manufacturer,
                    brand: cpu.brand,
                    speed: cpu.speed,
                    cores: cpu.cores,
                    physicalCores: cpu.physicalCores
                },
                memory: {
                    layout: mem.map(m => ({
                        size: m.size,
                        type: m.type,
                        clockSpeed: m.clockSpeed
                    }))
                },
                os: {
                    platform: os.platform,
                    distro: os.distro,
                    release: os.release,
                    hostname: os.hostname
                },
                graphics: {
                    controllers: graphics.controllers.map(g => ({
                        vendor: g.vendor,
                        model: g.model,
                        vram: g.vram,
                        driver: g.driverVersion
                    })),
                    displays: graphics.displays.map(d => ({
                        model: d.model,
                        resolution: `${d.resolutionX}x${d.resolutionY}`,
                        pixelDepth: d.pixelDepth
                    }))
                }
            };
        } catch (error) {
            console.error('Static data error:', error);
            return null;
        }
    }
}

module.exports = SystemMonitor;
