"""Real hardware & GPU status collection via PyTorch, NVML, and psutil."""

from __future__ import annotations

from typing import Any

import psutil
import torch

try:
    import pynvml

    _NVML_AVAILABLE = True
except Exception:
    pynvml = None
    _NVML_AVAILABLE = False


def get_system_stats() -> dict[str, Any]:
    """Return actual GPU, CUDA, CPU, and RAM metrics."""
    cuda_available = bool(torch.cuda.is_available())
    gpu_info: dict[str, Any] = {
        "cuda_available": cuda_available,
        "device_name": torch.cuda.get_device_name(0) if cuda_available else "CPU Only",
        "vram_used_mb": None,
        "vram_total_mb": None,
        "utilization_percent": None,
        "temperature_c": None,
        "status": "active" if cuda_available else "cpu_fallback",
    }

    if cuda_available and _NVML_AVAILABLE:
        try:
            pynvml.nvmlInit()
            handle = pynvml.nvmlDeviceGetHandleByIndex(0)
            mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
            util = pynvml.nvmlDeviceGetUtilizationRates(handle)
            temp = pynvml.nvmlDeviceGetTemperature(handle, pynvml.NVML_TEMPERATURE_GPU)
            gpu_info["vram_used_mb"] = round(mem.used / (1024 * 1024), 1)
            gpu_info["vram_total_mb"] = round(mem.total / (1024 * 1024), 1)
            gpu_info["utilization_percent"] = int(util.gpu)
            gpu_info["temperature_c"] = int(temp)
        except Exception:
            # Fallback to PyTorch memory allocation stats if NVML query fails
            try:
                props = torch.cuda.get_device_properties(0)
                gpu_info["vram_total_mb"] = round(props.total_memory / (1024 * 1024), 1)
                gpu_info["vram_used_mb"] = round(
                    torch.cuda.memory_allocated(0) / (1024 * 1024), 1
                )
            except Exception:
                pass
        finally:
            try:
                pynvml.nvmlShutdown()
            except Exception:
                pass

    mem = psutil.virtual_memory()
    return {
        "gpu": gpu_info,
        "cpu_percent": round(psutil.cpu_percent(interval=None), 1),
        "ram_used_gb": round(mem.used / (1024**3), 2),
        "ram_total_gb": round(mem.total / (1024**3), 2),
        "ram_percent": round(mem.percent, 1),
    }
