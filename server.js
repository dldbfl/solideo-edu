const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');
const si = require('systeminformation');
const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const PORT = 3000;

app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// GPU 모니터링 (NVIDIA)
let hasNvidia = null;
async function checkNvidia() {
    try {
        await execPromise('nvidia-smi --query-gpu=name --format=csv,noheader,nounits');
        hasNvidia = true;
    } catch { hasNvidia = false; }
}
checkNvidia();

async function getGpuData() {
    if (!hasNvidia) return { available: false, gpus: [] };
    try {
        const { stdout } = await execPromise(
            'nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,memory.total,memory.used,fan.speed,power.draw --format=csv,noheader,nounits'
        );
        const values = stdout.trim().split(',').map(v => v.trim());
        return {
            available: true,
            gpus: [{
                name: values[0] || 'GPU',
                temperature: parseFloat(values[1]) || 0,
                usage: parseFloat(values[2]) || 0,
                memoryTotal: parseFloat(values[3]) || 0,
                memoryUsed: parseFloat(values[4]) || 0,
                fanSpeed: parseFloat(values[5]) || 0,
                power: parseFloat(values[6]) || 0
            }]
        };
    } catch { return { available: false, gpus: [] }; }
}

async function getSystemData() {
    const [cpuLoad, cpuSpeed, cpuTemp, mem, fsSize, diskIO, netStats, processes] = await Promise.all([
        si.currentLoad(),
        si.cpuCurrentSpeed(),
        si.cpuTemperature(),
        si.mem(),
        si.fsSize(),
        si.disksIO(),
        si.networkStats(),
        si.processes()
    ]);

    let rxSpeed = 0, txSpeed = 0, rxTotal = 0, txTotal = 0;
    netStats.forEach(iface => {
        rxSpeed += iface.rx_sec || 0;
        txSpeed += iface.tx_sec || 0;
        rxTotal += iface.rx_bytes || 0;
        txTotal += iface.tx_bytes || 0;
    });

    const topCpu = processes.list.sort((a, b) => b.cpu - a.cpu).slice(0, 5);

    return {
        cpu: {
            usage: Math.round(cpuLoad.currentLoad * 100) / 100,
            cores: cpuLoad.cpus.map((c, i) => ({ id: i, usage: Math.round(c.load * 100) / 100 })),
            speed: cpuSpeed.avg || 0,
            temperature: cpuTemp.main || null
        },
        memory: {
            total: mem.total,
            used: mem.used,
            free: mem.free,
            usage: Math.round((mem.used / mem.total) * 10000) / 100
        },
        disk: {
            disks: fsSize.map(d => ({
                mount: d.mount, size: d.size, used: d.used, usage: Math.round(d.use * 100) / 100
            })),
            io: { read: diskIO?.rIO_sec || 0, write: diskIO?.wIO_sec || 0 }
        },
        network: { rxSpeed, txSpeed, rxTotal, txTotal },
        processes: topCpu.map(p => ({ name: p.name, cpu: Math.round(p.cpu * 100) / 100, mem: Math.round(p.mem * 100) / 100 })),
        timestamp: Date.now()
    };
}

io.on('connection', async (socket) => {
    console.log('Client connected');

    // 정적 시스템 정보 전송
    const [cpu, os, graphics] = await Promise.all([si.cpu(), si.osInfo(), si.graphics()]);
    socket.emit('static-data', {
        cpu: { brand: cpu.brand, cores: cpu.cores },
        os: { platform: os.platform, distro: os.distro, hostname: os.hostname },
        gpu: graphics.controllers[0]?.model || 'N/A'
    });

    // 1초마다 실시간 데이터 전송
    const interval = setInterval(async () => {
        try {
            const [sysData, gpuData] = await Promise.all([getSystemData(), getGpuData()]);
            socket.emit('system-data', { ...sysData, gpu: gpuData });
        } catch (err) { console.error(err); }
    }, 1000);

    socket.on('disconnect', () => {
        clearInterval(interval);
        console.log('Client disconnected');
    });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

server.listen(PORT, () => {
    console.log(`\n🖥️  시스템 리소스 모니터 서버 시작!`);
    console.log(`📊 http://localhost:${PORT} 에서 확인하세요.\n`);
});
