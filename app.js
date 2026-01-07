const API_BASE = "https://api.open-meteo.com/v1/forecast";
const GEO_BASE = "https://geocoding-api.open-meteo.com/v1/search";
const AQ_BASE = "https://air-quality-api.open-meteo.com/v1/air-quality";

// State
let state = {
    city: "New Delhi",
    lat: 28.6139,
    lon: 77.2090,
    weatherData: null,
    airQuality: null,
    savedLocations: JSON.parse(localStorage.getItem('weather_saved_locs')) || [],
    charts: {
        temp: null,
        wind: null,
        mainTemp: null,
        mainRain: null
    },
    map: null,
    markers: [],
    unit: localStorage.getItem('weather_unit') || 'celsius',
    theme: localStorage.getItem('weather_theme') || 'dark',
    calMonth: new Date().getMonth(),
    calYear: new Date().getFullYear()
};

// Selectors
const cityInput = document.getElementById('city-search');
const searchBtn = document.getElementById('search-btn');
const locateBtn = document.getElementById('locate-btn');
const headerLocation = document.getElementById('header-location');
const locationName = document.getElementById('location-name');
const currentTemp = document.getElementById('current-temp');
const realFeel = document.getElementById('real-feel');
const humidity = document.getElementById('humidity');
const windSpeed = document.getElementById('wind-speed');
const pressure = document.getElementById('pressure');
const currentDate = document.getElementById('current-date');
const currentTime = document.getElementById('current-time');
const hourlyScroll = document.getElementById('hourly-scroll');
const weeklyList = document.getElementById('weekly-forecast-list');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    applyStoredSettings();
    getUserLocation(); // Try getting user location on start
    startClock();
    setupNavigation();
    setupSettings();
    updateSaveBtnUI();
    setupCalendarNav();
});

function applyStoredSettings() {
    if (state.theme === 'light') document.body.classList.add('light-theme');
    // Set active states for toggle buttons in settings
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        const type = btn.closest('.setting-item')?.querySelector('h4')?.textContent;
        if (type === 'Temperature Unit' && btn.getAttribute('data-unit') === state.unit) {
            btn.parentElement.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        }
        if (type === 'Theme Mode' && btn.getAttribute('data-theme') === state.theme) {
            btn.parentElement.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        }
    });
}

function setupSettings() {
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const group = btn.parentElement;
            group.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const unit = btn.getAttribute('data-unit');
            const theme = btn.getAttribute('data-theme');

            if (unit) {
                state.unit = unit;
                localStorage.setItem('weather_unit', unit);
                fetchWeather();
            }
            if (theme) {
                state.theme = theme;
                localStorage.setItem('weather_theme', theme);
                document.body.classList.toggle('light-theme', theme === 'light');
            }
        });
    });
}

function updateSaveBtnUI() {
    const btn = document.getElementById('save-location-btn');
    if (!btn) return;
    const isSaved = state.savedLocations.some(l => l.name === state.city);
    btn.classList.toggle('active', isSaved);
    btn.style.color = isSaved ? 'var(--accent-primary)' : 'inherit';
}

document.getElementById('save-location-btn')?.addEventListener('click', toggleSavedLocation);

function toggleSavedLocation() {
    const exists = state.savedLocations.findIndex(l => l.name === state.city);
    if (exists > -1) {
        state.savedLocations.splice(exists, 1);
    } else {
        state.savedLocations.push({
            name: state.city,
            lat: state.lat,
            lon: state.lon,
            temp: state.weatherData?.current.temperature_2m,
            code: state.weatherData?.current.weather_code
        });
    }
    localStorage.setItem('weather_saved_locs', JSON.stringify(state.savedLocations));
    updateSaveBtnUI();
    renderSavedLocations();
}

function startClock() {
    setInterval(() => {
        const now = new Date();
        currentTime.textContent = now.toLocaleTimeString('en-US', { hour12: false });
    }, 1000);
}

function setupNavigation() {
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const pageId = btn.getAttribute('data-page');
            if (pageId) switchPage(pageId);
        });
    });

    // Theme toggle
    document.querySelector('.theme-toggle-btn')?.addEventListener('click', () => {
        document.body.classList.toggle('light-theme');
        state.theme = document.body.classList.contains('light-theme') ? 'light' : 'dark';
        localStorage.setItem('weather_theme', state.theme);
    });
}

function switchPage(pageId) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.getAttribute('data-page') === pageId));
    document.querySelectorAll('.page-view').forEach(p => p.classList.toggle('active', p.id === `${pageId}-page`));

    if (pageId === 'maps') setTimeout(initMap, 100);
    if (pageId === 'dashboard') {
        renderAllCharts();
        renderHourly();
        renderWeekly();
    }
    if (pageId === 'charts') setTimeout(renderAnalyticalCharts, 100);
    if (pageId === 'calendar') generateCalendar();
    if (pageId === 'saved') renderSavedLocations();
    if (pageId === 'air-quality') fetchAirQuality();
}

async function handleSearch() {
    const query = cityInput.value.trim();
    if (!query) return;

    searchBtn.disabled = true;
    try {
        const res = await fetch(`${GEO_BASE}?name=${query}&count=1&language=en&format=json`);
        const data = await res.json();
        if (data.results?.length > 0) {
            const loc = data.results[0];
            state.city = loc.name;
            state.lat = loc.latitude;
            state.lon = loc.longitude;
            fetchWeather();
        }
    } catch (e) { console.error(e); }
    searchBtn.disabled = false;
}

searchBtn.addEventListener('click', handleSearch);
cityInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleSearch(); });
locateBtn?.addEventListener('click', getUserLocation);

function getUserLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                state.lat = pos.coords.latitude;
                state.lon = pos.coords.longitude;
                state.city = "Current Location"; // Temporary until reverse geocoded
                reverseGeocode();
                fetchWeather();
            },
            (err) => {
                console.warn("Geolocation blocked or failed. Using default.", err);
                fetchWeather(); // Fallback to New York (default in state)
            }
        );
    } else {
        fetchWeather();
    }
}

async function reverseGeocode() {
    try {
        // Using Big Data Cloud free reverse geocoding API (no key required for low volume)
        const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${state.lat}&longitude=${state.lon}&localityLanguage=en`);
        const data = await res.json();
        if (data.city || data.locality) {
            state.city = data.city || data.locality;
            headerLocation.textContent = `${state.city}, ...`;
        }
    } catch (e) { console.error("Reverse geocoding failed", e); }
}

async function fetchWeather() {
    try {
        const unit = state.unit === 'fahrenheit' ? '&temperature_unit=fahrenheit' : '';
        const url = `${API_BASE}?latitude=${state.lat}&longitude=${state.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,surface_pressure,cloud_cover&hourly=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max&timezone=auto&forecast_days=14${unit}`;

        const res = await fetch(url);
        state.weatherData = await res.json();
        updateUI();
        updateSaveBtnUI();
        fetchAirQuality(true); // Background fetch AQ
    } catch (e) { console.error(e); }
}

function updateUI() {
    const d = state.weatherData;
    const cur = d.current;
    const unit = state.unit === 'fahrenheit' ? '°F' : '° C';

    headerLocation.textContent = `${state.city}, ${Math.round(cur.temperature_2m)}°`;
    locationName.textContent = `${state.city}, ${d.timezone_abbreviation || ''}`;
    currentTemp.textContent = `${Math.round(cur.temperature_2m)}${unit}`;
    realFeel.textContent = `${Math.round(cur.apparent_temperature)}${unit}`;
    humidity.textContent = `${cur.relative_humidity_2m}%`;
    windSpeed.textContent = `${cur.wind_speed_10m} km/h`;
    pressure.textContent = `${Math.round(cur.surface_pressure)} hpa`;

    const now = new Date();
    currentDate.textContent = now.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

    updateCircularProgress('rain', d.daily.precipitation_probability_max[0]);
    updateCircularProgress('uv', d.daily.uv_index_max[0] * 10);
    updateCircularProgress('cloud', cur.cloud_cover);

    // Update Status Labels
    const rainVal = d.daily.precipitation_probability_max[0];
    const uvVal = d.daily.uv_index_max[0];
    const cloudVal = cur.cloud_cover;

    document.getElementById('rain-status').textContent = rainVal < 30 ? 'Low' : (rainVal < 70 ? 'Moderate' : 'High');
    document.getElementById('uv-status').textContent = uvVal < 3 ? 'Low' : (uvVal < 7 ? 'Moderate' : 'High');
    document.getElementById('cloud-status').textContent = cloudVal < 30 ? 'Low' : (cloudVal < 70 ? 'Moderate' : 'High');

    // Dynamic Top Stats
    document.getElementById('morning-temp').textContent = `${Math.round(d.hourly.temperature_2m[6])}${unit}`;
    document.getElementById('afternoon-temp').textContent = `${Math.round(d.hourly.temperature_2m[14])}${unit}`;
    document.getElementById('evening-temp').textContent = `${Math.round(d.hourly.temperature_2m[19])}${unit}`;
    document.getElementById('night-temp').textContent = `${Math.round(d.hourly.temperature_2m[23])}${unit}`;

    renderAllCharts();
    renderHourly();
    renderWeekly();
}

function updateCircularProgress(id, val) {
    const el = document.getElementById(`${id}-progress`);
    if (!el) return;
    const pct = Math.min(Math.max(val, 0), 100);
    el.setAttribute('stroke-dasharray', `${pct}, 100`);
    el.parentElement.querySelector('.percentage').textContent = (id === 'cloud') ? `${pct}%` : `+${pct}%`;
}

function renderAllCharts() {
    renderMainCharts();
    renderWindChart();
}

function renderMainCharts() {
    const ctx = document.getElementById('temp-mini-chart').getContext('2d');
    const hourly = state.weatherData.hourly.temperature_2m.slice(0, 12);

    if (state.charts.temp) state.charts.temp.destroy();

    state.charts.temp = new Chart(ctx, {
        type: 'line',
        data: {
            labels: hourly.map((_, i) => i),
            datasets: [{
                data: hourly,
                borderColor: '#7c4dff',
                backgroundColor: 'rgba(124, 77, 255, 0.2)',
                fill: true,
                tension: 0.4,
                pointRadius: 0
            }]
        },
        options: {
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: { x: { display: false }, y: { display: false } },
            maintainAspectRatio: false
        }
    });
}

function renderWindChart() {
    const ctx = document.getElementById('wind-chart').getContext('2d');
    const hourlyWind = state.weatherData.hourly.wind_speed_10m.slice(0, 12);

    if (state.charts.wind) state.charts.wind.destroy();

    const gradient = ctx.createLinearGradient(0, 0, 0, 80);
    gradient.addColorStop(0, 'rgba(124, 77, 255, 0.4)');
    gradient.addColorStop(1, 'rgba(124, 77, 255, 0.0)');

    state.charts.wind = new Chart(ctx, {
        type: 'line',
        data: {
            labels: hourlyWind.map((_, i) => i),
            datasets: [{
                data: hourlyWind,
                borderColor: '#7c4dff',
                borderWidth: 3,
                tension: 0.5,
                pointRadius: 0,
                fill: true,
                backgroundColor: gradient
            }]
        },
        options: {
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: {
                x: { display: false },
                y: { display: false, min: Math.min(...hourlyWind) - 2, max: Math.max(...hourlyWind) + 2 }
            },
            maintainAspectRatio: false,
            responsive: true
        }
    });
}

function renderHourly() {
    const hourly = state.weatherData.hourly;
    hourlyScroll.innerHTML = '';

    for (let i = 0; i < 12; i++) {
        const time = new Date(hourly.time[i]).getHours();
        const label = i === 0 ? "Now" : `${time % 12 || 12}${time >= 12 ? 'pm' : 'am'}`;
        const item = document.createElement('div');
        item.className = `hourly-item ${i === 0 ? 'active' : ''}`;
        item.innerHTML = `
            <span>${label}</span>
            <div class="hourly-icon">${getIcon(hourly.weather_code[i])}</div>
            <strong>${Math.round(hourly.temperature_2m[i])}° C</strong>
        `;
        hourlyScroll.appendChild(item);
    }
}

function renderWeekly() {
    const daily = state.weatherData.daily;
    weeklyList.innerHTML = '';

    for (let i = 1; i < 6; i++) {
        const date = new Date(daily.time[i]);
        const day = date.toLocaleDateString('en-US', { weekday: 'long' });
        const dStr = date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });

        const item = document.createElement('div');
        item.className = 'daily-item';
        item.innerHTML = `
            <div class="d-info">
                <strong>${i === 1 ? 'Tomorrow' : day}</strong>
                <span class="d-date">${dStr}</span>
            </div>
            <div class="d-temp">${Math.round(daily.temperature_2m_max[i])}° C</div>
            <div class="d-icon">${getIcon(daily.weather_code[i])}</div>
        `;
        weeklyList.appendChild(item);
    }
}

function getIcon(code) {
    if (code === 0) return '☀️';
    if (code <= 3) return '⛅';
    if (code <= 65) return '🌧️';
    if (code <= 95) return '⛈️';
    return '☁️';
}

function renderAnalyticalCharts() {
    const d = state.weatherData;
    const unit = state.unit === 'fahrenheit' ? '°F' : '°C';

    // Main Temp Trend (7 Days)
    const tempCtx = document.getElementById('main-temp-chart').getContext('2d');
    if (state.charts.mainTemp) state.charts.mainTemp.destroy();

    state.charts.mainTemp = new Chart(tempCtx, {
        type: 'line',
        data: {
            labels: d.daily.time.slice(0, 7).map(t => new Date(t).toLocaleDateString('en-US', { weekday: 'short' })),
            datasets: [{
                label: `Max Temp (${unit})`,
                data: d.daily.temperature_2m_max.slice(0, 7),
                borderColor: '#7c4dff',
                backgroundColor: 'rgba(124, 77, 255, 0.1)',
                fill: true,
                tension: 0.3
            }, {
                label: `Min Temp (${unit})`,
                data: d.daily.temperature_2m_min.slice(0, 7),
                borderColor: '#00bcd4',
                backgroundColor: 'rgba(0, 188, 212, 0.1)',
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8e91af' } },
                x: { grid: { display: false }, ticks: { color: '#8e91af' } }
            },
            plugins: { legend: { labels: { color: '#fff' } } }
        }
    });

    // Rain Chart
    const rainCtx = document.getElementById('rain-chart-long').getContext('2d');
    if (state.charts.mainRain) state.charts.mainRain.destroy();

    state.charts.mainRain = new Chart(rainCtx, {
        type: 'bar',
        data: {
            labels: d.daily.time.slice(0, 7).map(t => new Date(t).toLocaleDateString('en-US', { weekday: 'short' })),
            datasets: [{
                label: 'Precipitation Prob (%)',
                data: d.daily.precipitation_probability_max.slice(0, 7),
                backgroundColor: '#00bcd4',
                borderRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8e91af' }, max: 100 },
                x: { grid: { display: false }, ticks: { color: '#8e91af' } }
            },
            plugins: { legend: { display: false } }
        }
    });
}

function setupCalendarNav() {
    document.getElementById('prev-month')?.addEventListener('click', () => {
        state.calMonth--;
        if (state.calMonth < 0) {
            state.calMonth = 11;
            state.calYear--;
        }
        generateCalendar();
    });
    document.getElementById('next-month')?.addEventListener('click', () => {
        state.calMonth++;
        if (state.calMonth > 11) {
            state.calMonth = 0;
            state.calYear++;
        }
        generateCalendar();
    });
}

function generateCalendar() {
    const grid = document.getElementById('calendar-month-grid');
    const display = document.getElementById('current-month-display');
    const now = new Date();
    const today = now.getDate();
    const isCurrentMonth = state.calYear === now.getFullYear() && state.calMonth === now.getMonth();

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    display.textContent = `${monthNames[state.calMonth]} ${state.calYear}`;

    grid.innerHTML = '';

    const firstDay = new Date(state.calYear, state.calMonth, 1).getDay();
    const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();

    for (let i = 0; i < firstDay; i++) {
        const empty = document.createElement('div');
        empty.className = 'cal-day empty';
        grid.appendChild(empty);
    }

    const d = state.weatherData;
    const daily = d?.daily;
    const unit = state.unit === 'fahrenheit' ? '°' : '°';

    for (let i = 1; i <= daysInMonth; i++) {
        const dayEl = document.createElement('div');
        dayEl.className = 'cal-day';
        if (isCurrentMonth && i === today) dayEl.classList.add('today');

        let weatherInfo = '';
        // Map weather data only for the upcoming 14 days from 'now'
        const cellDate = new Date(state.calYear, state.calMonth, i);
        const timeDiff = cellDate - new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const diffDays = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));

        if (daily && diffDays >= 0 && diffDays < daily.time.length) {
            weatherInfo = `
                <div class="cal-info">
                    <span>${getIcon(daily.weather_code[diffDays])}</span>
                    <span class="cal-temp">${Math.round(daily.temperature_2m_max[diffDays])}${unit}</span>
                </div>
            `;
        }

        dayEl.innerHTML = `
            <span class="cal-date">${i}</span>
            ${weatherInfo}
        `;
        grid.appendChild(dayEl);
    }
}

async function fetchAirQuality(background = false) {
    try {
        const url = `${AQ_BASE}?latitude=${state.lat}&longitude=${state.lon}&current=european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&timezone=auto`;
        const res = await fetch(url);
        state.airQuality = await res.json();
        if (!background) renderAirQuality();
    } catch (e) { console.error(e); }
}

function renderAirQuality() {
    const aq = state.airQuality?.current;
    if (!aq) return;

    document.getElementById('aqi-location').textContent = `Current status for ${state.city}`;
    const aqi = aq.european_aqi;
    const aqiProgress = document.getElementById('aqi-progress');
    const aqiValue = document.getElementById('aqi-value');
    const aqiStatus = document.getElementById('aqi-status');

    aqiProgress.setAttribute('stroke-dasharray', `${aqi}, 100`);
    aqiValue.textContent = aqi;

    let status = 'Good';
    let color = '#22c55e';
    if (aqi > 50) { status = 'Moderate'; color = '#eab308'; }
    if (aqi > 100) { status = 'Poor'; color = '#f97316'; }
    if (aqi > 150) { status = 'Unhealthy'; color = '#ef4444'; }

    aqiStatus.textContent = status;
    aqiStatus.style.color = color;
    aqiProgress.style.stroke = color;

    const list = document.getElementById('pollutants-list');
    list.innerHTML = '';
    const pollutants = [
        { name: 'PM2.5', val: aq.pm2_5, unit: 'μg/m³' },
        { name: 'PM10', val: aq.pm10, unit: 'μg/m³' },
        { name: 'NO₂', val: aq.nitrogen_dioxide, unit: 'μg/m³' },
        { name: 'O₃', val: aq.ozone, unit: 'μg/m³' },
        { name: 'CO', val: aq.carbon_monoxide, unit: 'μg/m³' },
        { name: 'SO₂', val: aq.sulphur_dioxide, unit: 'μg/m³' }
    ];

    pollutants.forEach(p => {
        const item = document.createElement('div');
        item.className = 'pollutant-item';
        item.innerHTML = `
            <span class="p-name">${p.name}</span>
            <span class="p-val">${Math.round(p.val)} ${p.unit}</span>
        `;
        list.appendChild(item);
    });
}

function renderSavedLocations() {
    const grid = document.getElementById('saved-locations-grid');
    grid.innerHTML = '';

    if (state.savedLocations.length === 0) {
        grid.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px;">No saved locations yet.</p>';
        return;
    }

    state.savedLocations.forEach((loc, index) => {
        const card = document.createElement('div');
        card.className = 'location-card';
        card.innerHTML = `
            <button class="remove-loc" onclick="event.stopPropagation(); removeSaved(${index})"><i data-lucide="x"></i></button>
            <div style="cursor: pointer" onclick="loadCity('${loc.name}', ${loc.lat}, ${loc.lon})">
                <h3>${loc.name}</h3>
                <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 15px;">
                    <span style="font-size: 2rem; font-weight: 700;">${Math.round(loc.temp || 0)}°</span>
                    <span style="font-size: 2rem;">${getIcon(loc.code || 0)}</span>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
    lucide.createIcons();
}

window.removeSaved = (index) => {
    state.savedLocations.splice(index, 1);
    localStorage.setItem('weather_saved_locs', JSON.stringify(state.savedLocations));
    renderSavedLocations();
    updateSaveBtnUI();
};

window.loadCity = (name, lat, lon) => {
    state.city = name;
    state.lat = lat;
    state.lon = lon;
    cityInput.value = name;
    fetchWeather();
    switchPage('dashboard');
};

function initMap() {
    if (state.map) {
        state.map.invalidateSize();
        return;
    }
    const mapEl = document.getElementById('map-container');
    if (!mapEl) return;

    state.map = L.map('map-container').setView([state.lat, state.lon], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(state.map);
    L.marker([state.lat, state.lon]).addTo(state.map);
}
