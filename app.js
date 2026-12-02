const grid = document.getElementById('chartGrid');
const timeframe = document.getElementById('timeframe');
let layout = 1;
const symbols = ['OANDA:XAUUSD','OANDA:XAUUSD','OANDA:XAUUSD','OANDA:XAUUSD'];
const intervals = ['1','3','5','15'];
function makeChart(symbol, interval) {
  const card = document.createElement('div');
  card.className = 'chart-card';
  card.style.cssText = 'min-height:360px;background:#131722;position:relative;';
  const container = document.createElement('div');
  container.style.cssText = 'width:100%;height:100%;';
  card.appendChild(container);

  const status = document.createElement('div');
  status.style.cssText = 'color:#c9a45c;padding:6px;font:12px Arial;';
  status.textContent = 'Loading UAENO1 GOLD data...';
  card.appendChild(status);

  const frameMap = {'1':'M1','3':'M3','5':'M5','15':'M15'};
  const frame = frameMap[String(interval)] || String(interval);

  const chartOptions = {
    width: 600,
    height: 400,
    layout: {
      background: { color: '#131722' },
      textColor: '#d1d4dc'
    },
    grid: {
      vertLines: { color: '#252a36' },
      horzLines: { color: '#252a36' }
    },
    rightPriceScale: { borderColor: '#363c4e' },
    timeScale: { borderColor: '#363c4e', timeVisible: true }
  };

  const library = window.LightweightCharts;
  if (!library) {
    status.textContent = 'Chart library not loaded.';
    return card;
  }

  const chart = library.createChart(container, chartOptions);
// UAENO1: Remember chart position
const savedRangeKey = 'uaeno1_chart_range_' + frame;
let isRestoringRange = false;

chart.timeScale().subscribeVisibleTimeRangeChange(range => {
  if (range && !isRestoringRange) {
    localStorage.setItem(savedRangeKey, JSON.stringify(range));
  }
});
const fullscreenBtn = document.createElement('button');

fullscreenBtn.textContent = '⛶ Full Screen';

fullscreenBtn.style.cssText =
  'position:absolute;top:10px;right:10px;z-index:20;background:#c9a45c;color:#000;border:0;padding:9px 12px;border-radius:5px;font-weight:bold;cursor:pointer;';

card.appendChild(fullscreenBtn);

fullscreenBtn.onclick = async () => {
  if (!document.fullscreenElement) {
    await card.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
};

card.addEventListener('fullscreenchange', () => {
  setTimeout(() => {
    chart.applyOptions({
      width: container.clientWidth,
      height: container.clientHeight
    });
   }, 100);
});
// UAENO1 Order Block drawing layers
const bullishOBSeries = chart.addSeries
  ? chart.addSeries(library.LineSeries, {
      color: '#00e676',
      lineWidth: 2,
      title: 'Bullish OB'
    })
  : chart.addLineSeries({
      color: '#00e676',
      lineWidth: 2,
      title: 'Bullish OB'
    });

const bearishOBSeries = chart.addSeries
  ? chart.addSeries(library.LineSeries, {
      color: '#ff7043',
      lineWidth: 2,
      title: 'Bearish OB'
    })
  : chart.addLineSeries({
      color: '#ff7043',
      lineWidth: 2,
      title: 'Bearish OB'
    });
  const candleOptions = {
    upColor: '#26a69a',
    downColor: '#ef5350',
    borderVisible: false,
    wickUpColor: '#26a69a',
    wickDownColor: '#ef5350'
  };

  const candles = chart.addSeries
    ? chart.addSeries(library.CandlestickSeries, candleOptions)
    : chart.addCandlestickSeries(candleOptions);
   let signalMarkerController = null;
// UAENO1 Order Block storage
let bullishOB = [];
let bearishOB = [];
let obLines = [];
// UAENO1 GOLD PRO - Range Filter lines
  const rangeFilterLine = chart.addSeries
    ? chart.addSeries(library.LineSeries, {
        color: '#05ff9b',
        lineWidth: 3,
        title: 'Range Filter'
      })
    : chart.addLineSeries({
        color: '#05ff9b',
        lineWidth: 3,
        title: 'Range Filter'
      });

  const upperBandLine = chart.addSeries
    ? chart.addSeries(library.LineSeries, {
        color: 'rgba(5,255,155,0.25)',
        lineWidth: 1,
        title: 'Upper Band'
      })
    : chart.addLineSeries({
        color: 'rgba(5,255,155,0.25)',
        lineWidth: 1,
        title: 'Upper Band'
      });

  const lowerBandLine = chart.addSeries
    ? chart.addSeries(library.LineSeries, {
        color: 'rgba(255,5,131,0.25)',
        lineWidth: 1,
        title: 'Lower Band'
      })
    : chart.addLineSeries({
        color: 'rgba(255,5,131,0.25)',
        lineWidth: 1,
        title: 'Lower Band'
      });
  async function loadData() {
    try {
      const client = window.supabaseClient;

      if (!client) {
        status.textContent = 'Supabase connection not found.';
        return;
      }

     let data = [];
      let feedSource = 'TradingView';

      try {
        const tvTimeframe = frame === 'M3' ? '1' :
          frame === 'M5' ? '5' :
          frame === 'M15' ? '15' : '1';

        const { data: feedResult, error: feedError } =
          await client.functions.invoke('tradingview-feed', {
            body: {
              timeframe: tvTimeframe,
              range: frame === 'M3' ? 900 : 300
            }
          });
console.log('UAENO1 TradingView response:', feedResult);
      console.log('UAENO1 TradingView error:', feedError);
        if (feedError) throw feedError;

        const history = feedResult?.data?.history;

        if (!feedResult?.success || !Array.isArray(history) || history.length === 0) {
          throw new Error('TradingView returned no candle history');
        }

        data = history.slice().reverse().map(candle => ({
          candle_time: Number(candle.time),
          open_price: Number(candle.open),
          high_price: Number(candle.max),
          low_price: Number(candle.min),
          close_price: Number(candle.close),
          volume: Number(candle.volume || 0)
        }));

        if (frame === 'M3') {
          const grouped = new Map();

          data.forEach(candle => {
            const bucket = Math.floor(candle.candle_time / 180) * 180;
            const existing = grouped.get(bucket);

            if (!existing) {
              grouped.set(bucket, {
                ...candle,
                candle_time: bucket
              });
            } else {
              existing.high_price = Math.max(existing.high_price, candle.high_price);
              existing.low_price = Math.min(existing.low_price, candle.low_price);
              existing.close_price = candle.close_price;
              existing.volume += candle.volume;
            }
          });

          data = Array.from(grouped.values());
        }

      } catch (tvError) {
        console.warn('TradingView feed failed. Using MT5 backup:', tvError);

        feedSource = 'MT5 Backup';

        const { data: mt5Rows, error: mt5Error } = await client
          .from('mt5_candles')
          .select('candle_time,open_price,high_price,low_price,close_price')
          .eq('symbol', 'XAUUSD')
          .eq('timeframe', frame)
          .order('candle_time', { ascending: false })
          .limit(300);

        if (mt5Error) throw mt5Error;

        data = (mt5Rows || []).reverse().map(row => ({
          ...row,
          volume: Number(row.volume || 0)
        }));
      }

      if (!data || data.length === 0) {
        status.textContent = 'No candle data found for ' + frame;
        return;
      }

      const chartData = data.map(row => ({
        time: Number(row.candle_time),
        open: Number(row.open_price),
        high: Number(row.high_price),
        low: Number(row.low_price),
        close: Number(row.close_price)
      }));
// UAENO1 GOLD PRO - Range Filter calculation
      function calculateEMA(values, period) {
        const result = [];
        const alpha = 2 / (period + 1);
        let previous = values[0];

        values.forEach((value, index) => {
          previous = index === 0
            ? value
            : value * alpha + previous * (1 - alpha);
          result.push(previous);
        });

        return result;
      }

      const closes = chartData.map(c => c.close);
// UAENO1 Bullish and Bearish Order Block detection
bullishOB = [];
bearishOB = [];

for (let i = 2; i < chartData.length; i++) {
  const previous = chartData[i - 1];
  const current = chartData[i];

  // Bullish OB: last bearish candle before strong bullish move
  if (
    previous.close < previous.open &&
    current.close > current.open &&
    current.close > previous.high
  ) {
    bullishOB.push({
      top: previous.high,
      bottom: previous.low,
      time: previous.time,
      volume: Number(data[data.length - 1 - i]?.volume || 0)
    });
  }

  // Bearish OB: last bullish candle before strong bearish move
  if (
    previous.close > previous.open &&
    current.close < current.open &&
    current.close < previous.low
  ) {
    bearishOB.push({
      top: previous.high,
      bottom: previous.low,
      time: previous.time,
      volume: Number(data[data.length - 1 - i]?.volume || 0)
    });
  }
}
      const changes = closes.map((value, i) =>
        i === 0 ? 0 : Math.abs(value - closes[i - 1])
      );

      const averageRange = calculateEMA(changes, 20);
      const smoothRange = calculateEMA(averageRange, 39)
        .map(value => value * 3.5);

      let filterValue = closes[0];
      let direction = 0;
      let previousCondition = 0;

      const filterData = [];
      const signalMarkers = [];
      const upperData = [];
      const lowerData = [];

      for (let i = 0; i < chartData.length; i++) {
        const price = closes[i];
        const range = smoothRange[i];

        if (price - range > filterValue) {
          filterValue = price - range;
        } else if (price + range < filterValue) {
          filterValue = price + range;
        }

        if (i > 0) {
          direction = filterValue > filterData[i - 1].value
            ? 1
            : filterValue < filterData[i - 1].value
              ? -1
              : direction;
        }

        const longCondition =
          price > filterValue && direction === 1;

        const shortCondition =
          price < filterValue && direction === -1;

        const buySignal = longCondition && previousCondition === -1;
        const sellSignal = shortCondition && previousCondition === 1;
if (buySignal) {
  signalMarkers.push({
    time: chartData[i].time,
    position: 'belowBar',
    color: '#05ff9b',
    shape: 'arrowUp',
    text: 'BUY'
  });
}

if (sellSignal) {
  signalMarkers.push({
    time: chartData[i].time,
    position: 'aboveBar',
    color: '#ff0583',
    shape: 'arrowDown',
    text: 'SELL'
  });
}
        if (longCondition) previousCondition = 1;
        else if (shortCondition) previousCondition = -1;

        filterData.push({ time: chartData[i].time, value: filterValue });
        upperData.push({ time: chartData[i].time, value: filterValue + range });
        lowerData.push({ time: chartData[i].time, value: filterValue - range });
      }
// UAENO1 Market Structure - Pivot and Break Detection
const pivotLength = 2;

let lastPH = null;
let lastPL = null;

for (let i = pivotLength * 2; i < chartData.length; i++) {
  const pivotIndex = i - pivotLength;
  const pivot = chartData[pivotIndex];

  let isPivotHigh = true;
  let isPivotLow = true;

  for (let j = 1; j <= pivotLength; j++) {
    if (
      pivot.high <= chartData[pivotIndex - j].high ||
      pivot.high <= chartData[pivotIndex + j].high
    ) isPivotHigh = false;

    if (
      pivot.low >= chartData[pivotIndex - j].low ||
      pivot.low >= chartData[pivotIndex + j].low
    ) isPivotLow = false;
  }

  if (isPivotHigh) lastPH = pivot.high;
  if (isPivotLow) lastPL = pivot.low;

  const previousClose = chartData[i - 1].close;
  const currentClose = chartData[i].close;

  if (lastPH !== null &&
      previousClose <= lastPH &&
      currentClose > lastPH) {
    signalMarkers.push({
      time: chartData[i].time,
      position: 'belowBar',
      color: '#05ff9b',
      shape: 'arrowUp',
      text: 'BUY CHoCH+'
    });
    lastPH = null;
  }

  if (lastPL !== null &&
      previousClose >= lastPL &&
      currentClose < lastPL) {
    signalMarkers.push({
      time: chartData[i].time,
      position: 'aboveBar',
      color: '#ff0583',
      shape: 'arrowDown',
      text: 'SELL CHoCH+'
    });
    lastPL = null;
  }
}
      rangeFilterLine.setData(filterData);
      upperBandLine.setData(upperData);
      lowerBandLine.setData(lowerData);
// Draw latest valid UAENO1 Order Block levels
const lastTime = chartData[chartData.length - 1].time;

const currentPrice = chartData[chartData.length - 1].close;

const latestBullish = [...bullishOB].reverse()
  .find(ob => Number.isFinite(ob.top) && ob.top < currentPrice);

const latestBearish = [...bearishOB].reverse()
  .find(ob => Number.isFinite(ob.bottom) && ob.bottom > currentPrice);

const validBullish = latestBullish &&
  Number.isFinite(latestBullish.top) &&
  latestBullish.time < lastTime;

const validBearish = latestBearish &&
  Number.isFinite(latestBearish.bottom) &&
  latestBearish.time < lastTime;

bullishOBSeries.setData(
  validBullish
    ? [
        { time: latestBullish.time, value: latestBullish.top },
        { time: lastTime, value: latestBullish.top }
      ]
    : []
);

bearishOBSeries.setData(
  validBearish
    ? [
        { time: latestBearish.time, value: latestBearish.bottom },
        { time: lastTime, value: latestBearish.bottom }
      ]
    : []
);	candles.setData(chartData);
// Restore saved chart position
try {
  const savedRange = localStorage.getItem(savedRangeKey);

  if (savedRange) {
    isRestoringRange = true;
    const rangeToRestore = JSON.parse(savedRange);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        chart.timeScale().setVisibleRange(rangeToRestore);
        isRestoringRange = false;
      });
    });
  } else {
    chart.timeScale().fitContent();
  }

} catch (error) {
  isRestoringRange = false;
  console.log('Chart position restore:', error);
}
// Display UAENO1 BUY/SELL markers
      signalMarkers.sort((a, b) => a.time - b.time);

      if (library.createSeriesMarkers) {
        if (signalMarkerController) {
          signalMarkerController.setMarkers(signalMarkers);
        } else {
          signalMarkerController =
            library.createSeriesMarkers(candles, signalMarkers);
        }
      } else if (candles.setMarkers) {
        candles.setMarkers(signalMarkers);
      }
      
      chart.timeScale().fitContent();
      status.textContent = 'UAENO1 GOLD · MT5 · ' + frame;
    } catch (error) {
      console.error('UAENO1 chart error:', error);
      status.textContent = 'Chart error: ' + error.message;
    }
  }

  function resizeChart() {
    const width = container.clientWidth;
    if (width > 0) chart.applyOptions({ width });
  }

  if (window.ResizeObserver) {
    const observer = new ResizeObserver(resizeChart);
    observer.observe(container);
  }

  requestAnimationFrame(resizeChart);
  loadData();

  const timer = setInterval(loadData, 5000);
  card.dataset.chartTimer = String(timer);

  return card;
}

function renderCharts() {
  grid.querySelectorAll('.chart-card').forEach(card => {
    if (card.dataset.chartTimer) {
      clearInterval(Number(card.dataset.chartTimer));
    }
  });

  grid.className = `chart-grid ${layout===1?'one':layout===2?'two':'four'}`;
  grid.replaceChildren();

  for (let i = 0; i < layout; i++) {
    grid.append(
      makeChart(symbols[i], layout === 1 ? timeframe.value : intervals[i])
    );
  }
}
document.querySelectorAll('.layout-btn').forEach(btn=>btn.addEventListener('click',()=>{
  layout = Number(btn.dataset.layout);
  document.querySelectorAll('.layout-btn').forEach(b=>b.classList.toggle('active',b===btn));
  renderCharts();
}));
timeframe.addEventListener('change',()=>{if(layout===1)renderCharts();});
const toast=document.getElementById('toast');let toastTimer;
document.querySelectorAll('[data-message]').forEach(btn=>btn.addEventListener('click',()=>{toast.textContent=btn.dataset.message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3500)}));
document.getElementById('menuToggle').addEventListener('click',()=>document.getElementById('nav').classList.toggle('open'));
document.querySelectorAll('#nav a').forEach(a=>a.addEventListener('click',()=>document.getElementById('nav').classList.remove('open')));
document.getElementById('year').textContent=new Date().getFullYear();
renderCharts();
// ===================================
// UAENO1 GOLD - SUPABASE MEMBER LOGIN
// ===================================

const authClient = window.supabaseClient;

const authModal = document.getElementById('authModal');
const authForm = document.getElementById('authForm');
const authTitle = document.getElementById('authTitle');
const authMessage = document.getElementById('authMessage');
const authName = document.getElementById('authName');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const authSubmit = document.getElementById('authSubmit');
const authStatus = document.getElementById('authStatus');
const loginBtn = document.getElementById('loginBtn');
const registerBtn = document.getElementById('registerBtn');
const switchAuth = document.getElementById('switchAuth');

let authMode = 'login';

function showAuth(mode) {
  authMode = mode;
  authModal.style.display = 'flex';
  authTitle.textContent = mode === 'login' ? 'Member Sign In' : 'Create Account';
  authMessage.textContent = mode === 'login'
    ? 'Welcome back to UAENO1 GOLD'
    : 'Join UAENO1 GOLD for free';
  authName.style.display = mode === 'register' ? 'block' : 'none';
  authName.required = mode === 'register';
  authPassword.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  authSubmit.textContent = mode === 'login' ? 'Sign In' : 'Create Account';
  switchAuth.textContent = mode === 'login'
    ? 'Create an account'
    : 'Already have an account? Sign in';
  authStatus.textContent = '';
}

loginBtn.addEventListener('click', async () => {
  const { data } = await authClient.auth.getSession();

  if (data.session) {
    await authClient.auth.signOut();
    authStatus.textContent = 'You have signed out.';
    return;
  }

  showAuth('login');
});

registerBtn.addEventListener('click', () => showAuth('register'));

document.getElementById('closeAuth').addEventListener('click', () => {
  authModal.style.display = 'none';
});

switchAuth.addEventListener('click', () => {
  showAuth(authMode === 'login' ? 'register' : 'login');
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!authClient) {
    authStatus.textContent = 'Supabase connection not found.';
    return;
  }

  authSubmit.disabled = true;
  authStatus.textContent = 'Please wait...';

  const email = authEmail.value.trim();
  const password = authPassword.value;

  let result;

  if (authMode === 'register') {
    result = await authClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: authName.value.trim()
        }
      }
    });
  } else {
    result = await authClient.auth.signInWithPassword({
      email,
      password
    });
  }

  authSubmit.disabled = false;

  if (result.error) {
    authStatus.textContent = result.error.message;
    return;
  }

  authStatus.textContent = 'Welcome to UAENO1 GOLD!';
  authForm.reset();
  authModal.style.display = 'none';
});
authClient.auth.onAuthStateChange((event, session) => {
  if (session) {
    loginBtn.textContent = 'Sign Out';
    registerBtn.style.display = 'none';
  } else {
    loginBtn.textContent = 'Sign In';
    registerBtn.style.display = '';
  }
});
// ===================================
// UAENO1 GOLD MEMBER DASHBOARD
// ===================================

const dashboard = document.getElementById('memberDashboard');
const memberName = document.getElementById('memberName');
const memberEmail = document.getElementById('memberEmail');
const memberLogout = document.getElementById('memberLogout');

async function updateMemberDashboard(session) {
  if (!dashboard) return;

  if (!session) {
    dashboard.style.display = 'none';
    return;
  }

  const user = session.user;

  memberName.textContent =
    user.user_metadata?.display_name || 'Member';

  memberEmail.textContent = user.email || '';

  dashboard.style.display = 'block';
}

authClient.auth.getSession().then(({ data }) => {
  updateMemberDashboard(data.session);
});

authClient.auth.onAuthStateChange((event, session) => {
  updateMemberDashboard(session);
});

memberLogout?.addEventListener('click', async () => {
  const { error } = await authClient.auth.signOut();

  if (error) {
    alert(error.message);
  } else {
    dashboard.style.display = 'none';
    authModal.style.display = 'none';
    alert('You have signed out successfully.');
  }
});

console.log('UAENO1 GOLD dashboard ready.');
// ===================================
// UAENO1 GOLD ADMIN DASHBOARD
// ===================================

const adminDashboard = document.getElementById('adminDashboard');
const totalMembers = document.getElementById('totalMembers');
const loadMembers = document.getElementById('loadMembers');
const memberList = document.getElementById('memberList');

async function checkAdmin(session) {
  if (!adminDashboard) return;

  adminDashboard.style.display = 'none';

  if (!session) return;

  const { data, error } = await authClient.rpc(
    'is_uaeno1_admin'
  );

  if (error) {
    console.error('Admin verification failed:', error);
    return;
  }

  if (data === true) {
    adminDashboard.style.display = 'block';
  }
}

authClient.auth.onAuthStateChange((event, session) => {
  checkAdmin(session);
});

authClient.auth.getSession().then(({ data }) => {
  checkAdmin(data.session);
});

loadMembers?.addEventListener('click', async () => {
  memberList.textContent = 'Loading members...';

  const { data, error } = await authClient
    .from('member_profiles')
    .select('id, display_name, email, role, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    memberList.textContent = error.message;
    return;
  }

  totalMembers.textContent = data.length;

  memberList.replaceChildren();

  data.forEach(member => {
  const item = document.createElement('div');
  item.style.padding = '12px';
  item.style.borderBottom = '1px solid #d4af37';

  const name = document.createElement('strong');
  name.textContent = member.display_name || 'Member';

  const details = document.createElement('p');
  details.textContent = member.email || 'No email';

  const suspendBtn = document.createElement('button');
  suspendBtn.textContent = 'Suspend';
  suspendBtn.className = 'btn btn-gold';

  const activateBtn = document.createElement('button');
  activateBtn.textContent = 'Approve';
  activateBtn.className = 'btn btn-gold';

  suspendBtn.addEventListener('click', () =>
    manageMember(member.id, 'suspend')
  );

  activateBtn.addEventListener('click', () =>
    manageMember(member.id, 'activate')
  );

  item.append(name, details, suspendBtn, activateBtn);
  memberList.append(item);

  });
});
async function manageMember(userId, action) {
  const newStatus =
    action === 'suspend' ? 'suspended' : 'active';

  const confirmation = confirm(
    action === 'suspend'
      ? 'Suspend this member?'
      : 'Approve or activate this member?'
  );

  if (!confirmation) return;

  const { data, error } = await authClient.rpc(
    'uaeno1_admin_update_member',
    {
      target_user_id: userId,
      new_status: newStatus,
      grant_indicator: false
    }
  );

  if (error) {
    alert('Error: ' + error.message);
    return;
  }

  alert('Member status successfully updated.');
  loadMembers.click();
}
