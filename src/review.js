// 评分提示：只在两个时机记账——App 打开、用户真的存下一条记录之后。
// 门槛（打开 ≥3 次、完成 ≥1 次、120 天内一次）由原生侧判断；原生缺失时静默跳过。
import { noteOpen, noteValue } from '../modules/review-prompt';

export function reviewOnOpen() {
  try {
    return noteOpen();
  } catch (e) {
    return false;
  }
}

export function reviewOnValue() {
  try {
    return noteValue();
  } catch (e) {
    return false;
  }
}
