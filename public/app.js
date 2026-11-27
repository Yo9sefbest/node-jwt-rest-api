const healthDot = document.querySelector('#health-dot');
const healthLabel = document.querySelector('#health-label');

async function checkHealth() {
  try {
    const response = await fetch('/health', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Health check returned ${response.status}`);
    const health = await response.json();
    if (health.status !== 'ok') throw new Error('API reported an unhealthy status');

    healthDot.classList.add('is-up');
    healthLabel.textContent = 'API is online';
  } catch {
    healthDot.classList.add('is-down');
    healthLabel.textContent = 'API is unavailable';
  }
}

checkHealth();
