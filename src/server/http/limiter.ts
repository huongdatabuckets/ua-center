import "server-only";

/**
 * Giới hạn số việc chạy cùng lúc. Việc vượt giới hạn xếp hàng theo thứ tự đến.
 * Phase 2 cần để không bắn quá nhiều truy vấn vào Databuckets khi nhiều người mở dashboard cùng lúc.
 */
/** Hàng đợi đã đầy: máy chủ đang quá tải, client nên thử lại sau. */
export class BusyError extends Error {
  constructor() {
    super("The server is busy.");
    this.name = "BusyError";
  }
}

export interface Limiter {
  run<T>(task: () => Promise<T>): Promise<T>;
  readonly active: number;
  readonly queued: number;
}

/** `maxQueued`: số việc tối đa được xếp hàng; vượt thì từ chối ngay bằng BusyError để hàng đợi không phình vô hạn. */
export function createLimiter(maxConcurrent: number, maxQueued = Number.POSITIVE_INFINITY): Limiter {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new RangeError("Giới hạn phải là số nguyên dương.");
  let active = 0;
  const queue: Array<() => void> = [];

  function release() {
    active--;
    queue.shift()?.();
  }

  return {
    run(task) {
      return new Promise((resolve, reject) => {
        const start = () => {
          active++;
          // Bọc trong Promise.resolve().then để lỗi ném đồng bộ trong task cũng thành Promise bị từ chối.
          Promise.resolve().then(task).then(resolve, reject).finally(release);
        };
        if (active < maxConcurrent) start();
        else if (queue.length >= maxQueued) reject(new BusyError());
        else queue.push(start);
      });
    },
    get active() {
      return active;
    },
    get queued() {
      return queue.length;
    },
  };
}
