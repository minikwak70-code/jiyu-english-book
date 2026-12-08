// The old origin retains the original reading records. Access them only on request.
function exportReadingRecords() {
  const status = document.getElementById('status');
  try {
    const saved = localStorage.getItem('jiyu-english-book-v1');
    if (!saved) {
      status.textContent = '이 브라우저에 저장된 독서 기록이 없어요. 책을 읽던 태블릿과 브라우저에서 열어 주세요.';
      return;
    }
    const { progress = {}, words = {}, stickers = [], size = 1, tipSeen = false } = JSON.parse(saved);
    const backup = { format: 'jiyu-reading-records-v1', state: { progress, words, stickers, size, tipSeen } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jiyu-reading-records.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    status.textContent = '새 가족 책방에서 다운로드한 jiyu-reading-records.json 파일을 골라 주세요.';
  } catch {
    status.textContent = '독서 기록을 내보내지 못했어요. 예전에 읽던 브라우저에서 다시 시도해 주세요.';
  }
}

document.getElementById('export-records')?.addEventListener('click', exportReadingRecords);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}
