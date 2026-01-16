const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

class GpuMonitor {
    constructor() {
        this.hasNvidia = null;
        this.checkNvidia();
    }

    async checkNvidia() {
        try {
            await execPromise('nvidia-smi --query-gpu=name --format=csv,noheader,nounits');
            this.hasNvidia = true;
        } catch {
            this.hasNvidia = false;
            console.log('NVIDIA GPU not detected or nvidia-smi not available');
        }
    }

    async getGpuData() {
        if (this.hasNvidia === null) {
            await this.checkNvidia();
        }

        if (!this.hasNvidia) {
            return this.getDefaultGpuData();
        }

        try {
            const { stdout } = await execPromise(
                'nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,utilization.memory,memory.total,memory.used,memory.free,fan.speed,power.draw,power.limit --format=csv,noheader,nounits'
            );

            const lines = stdout.trim().split('\n');
            const gpus = lines.map((line, index) => {
                const values = line.split(',').map(v => v.trim());

                return {
                    id: index,
                    name: values[0] || 'Unknown GPU',
                    temperature: parseFloat(values[1]) || 0,
                    usage: parseFloat(values[2]) || 0,
                    memoryUsage: parseFloat(values[3]) || 0,
                    memoryTotal: parseFloat(values[4]) || 0,
                    memoryUsed: parseFloat(values[5]) || 0,
                    memoryFree: parseFloat(values[6]) || 0,
                    fanSpeed: parseFloat(values[7]) || 0,
                    powerDraw: parseFloat(values[8]) || 0,
                    powerLimit: parseFloat(values[9]) || 0
                };
            });

            return {
                available: true,
                type: 'nvidia',
                gpus
            };
        } catch (error) {
            console.error('GPU data error:', error);
            return this.getDefaultGpuData();
        }
    }

    getDefaultGpuData() {
        return {
            available: false,
            type: 'unknown',
            gpus: [],
            message: 'GPU 모니터링 사용 불가 (NVIDIA GPU가 없거나 nvidia-smi가 설치되지 않음)'
        };
    }

    async getGpuProcesses() {
        if (!this.hasNvidia) {
            return [];
        }

        try {
            const { stdout } = await execPromise(
                'nvidia-smi --query-compute-apps=pid,name,used_memory --format=csv,noheader,nounits'
            );

            const lines = stdout.trim().split('\n');
            if (lines[0] === '') return [];

            return lines.map(line => {
                const values = line.split(',').map(v => v.trim());
                return {
                    pid: parseInt(values[0]) || 0,
                    name: values[1] || 'Unknown',
                    memoryUsed: parseFloat(values[2]) || 0
                };
            });
        } catch {
            return [];
        }
    }
}

module.exports = GpuMonitor;
