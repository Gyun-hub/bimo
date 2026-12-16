// 사용량 캐시를 그대로 돌려줄지. Claude 는 서버에 묻는 거라 평소 1분 안에는 다시 묻지 않는다.
// force(다시 조회)여도 마지막 조회 10초 안이면 캐시로 답한다 — 연타로 서버에 막히지 않게(429).
// Codex 는 이 PC 파일만 읽어 매번 새로 본다.
const useCachedUsage = (agent, hit, force, now = Date.now()) =>
  agent === 'claude' && !!hit && now - hit.at < (force ? 10000 : 60000);

module.exports = { useCachedUsage };
