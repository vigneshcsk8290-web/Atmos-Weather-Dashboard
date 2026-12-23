// ATMOS — Open-Meteo weather dashboard
const API = {
  geocode: "https://geocoding-api.open-meteo.com/v1/search",
  forecast: "https://api.open-meteo.com/v1/forecast"
};

const $ = (id) => document.getElementById(id);
const form = $("searchForm");
const cityInput = $("cityInput");
const searchButton = $("searchButton");
const statusMessage = $("statusMessage");
const toast = $("toast");
let currentUnit = "celsius";
let latestWeather = null;
let latestForecast = null;
let activeForecastIndex = 0;

const weatherTypes = {
  0: ["Clear sky", "sun", "☀", "A bright, open sky."],
  1: ["Mainly clear", "sun", "🌤", "A mostly clear day with a little cloud."],
  2: ["Partly cloudy", "cloud", "⛅", "A mix of sunshine and passing clouds."],
  3: ["Overcast", "cloud", "☁", "Clouds are taking center stage."],
  45: ["Fog", "fog", "🌫", "Mist and reduced visibility."],
  48: ["Rime fog", "fog", "🌫", "Foggy conditions with icy deposits."],
  51: ["Light drizzle", "rain", "🌦", "A little drizzle in the air."],
  53: ["Drizzle", "rain", "🌦", "Steady light drizzle."],
  55: ["Dense drizzle", "rain", "🌧", "Persistent drizzle overhead."],
  56: ["Freezing drizzle", "snow", "🌧", "Freezing drizzle — take care outdoors."],
  57: ["Heavy freezing drizzle", "snow", "🌧", "Heavy freezing drizzle — take care outdoors."],
  61: ["Light rain", "rain", "🌦", "Light rain is expected."],
  63: ["Rain", "rain", "🌧", "Rain is moving through the area."],
  65: ["Heavy rain", "rain", "🌧", "Heavy rain — plan for wet conditions."],
  66: ["Freezing rain", "snow", "🌧", "Freezing rain — take extra care."],
  67: ["Heavy freezing rain", "snow", "🌧", "Hazardous freezing rain conditions."],
  71: ["Light snow", "snow", "🌨", "Light snow is falling."],
  73: ["Snow", "snow", "❄", "Snowy conditions across the area."],
  75: ["Heavy snow", "snow", "❄", "Heavy snowfall is expected."],
  77: ["Snow grains", "snow", "❄", "Snow grains are possible."],
  80: ["Rain showers", "rain", "🌦", "Passing rain showers."],
  81: ["Rain showers", "rain", "🌧", "Showers may come and go."],
  82: ["Heavy showers", "rain", "🌧", "Heavy showers — carry an umbrella."],
  85: ["Snow showers", "snow", "🌨", "Snow showers are possible."],
  86: ["Heavy snow showers", "snow", "❄", "Heavy snow showers are expected."],
  95: ["Thunderstorm", "storm", "⛈", "Thunderstorms in the area."],
  96: ["Thunderstorm with hail", "storm", "⛈", "Thunderstorms with possible hail."],
  99: ["Severe thunderstorm", "storm", "⛈", "Severe storm conditions — stay safe."]
};

function weatherInfo(code) {
  return weatherTypes[code] || ["Variable conditions", "cloud", "☁", "Weather conditions may vary."];
}
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 3400);
}
function setLoading(loading) {
  searchButton.disabled = loading;
  searchButton.querySelector("span").textContent = loading ? "Loading…" : "Explore";
  statusMessage.textContent = loading ? "Finding the latest forecast…" : statusMessage.textContent;
}
async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Weather service returned ${response.status}. Please try again.`);
  return response.json();
}
// Photon searches OSM places worldwide, including administrative regions.
// Open-Meteo geocoding is a fallback if Photon is unavailable.
async function findPlaces(query) {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({q:query, limit:"10", lang:"en"});
  try {
    const response = await getJSON(url);
    return (response.features || []).map(f => {
      const p = f.properties || {}, coords = f.geometry?.coordinates;
      if (!coords || !p.name) return null;
      return {name:p.name, admin1:p.state || p.county || "", country:p.country || "", latitude:coords[1], longitude:coords[0], type:p.type || p.osm_value || ""};
    }).filter(Boolean);
  } catch (error) {
    const fallback = new URL(API.geocode);
    fallback.search = new URLSearchParams({name:query,count:"10",language:"en",format:"json"});
    const data = await getJSON(fallback);
    return data.results || [];
  }
}
function placeLabel(p) {
  return [p.name,p.admin1,p.country].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", ");
}
async function searchCity(city, selectedPlace = null) {
  const places = selectedPlace ? [selectedPlace] : await findPlaces(city);
  if (!places.length) throw new Error(`We couldn't find "${city}". Check the spelling and try again.`);
  const place = places[0];
  const weatherUrl = new URL(API.forecast);
  weatherUrl.search = new URLSearchParams({
    latitude: place.latitude,
    longitude: place.longitude,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max",
    forecast_days: "7",
    timezone: "auto"
  });
  const data = await getJSON(weatherUrl);
  return { place, data };
}
function formatDate(dateString, options) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString(undefined, options);
}
function displayTemperature(celsius) {
  return currentUnit === "celsius" ? Math.round(celsius) : Math.round(celsius * 9 / 5 + 32);
}
// Background bands use the raw Celsius temperature, independent of the display unit.
function temperatureTheme(celsius) {
  if (!Number.isFinite(celsius)) return "mild";
  if (celsius < 0) return "freezing";
  if (celsius < 10) return "cold";
  if (celsius < 20) return "cool";
  if (celsius < 30) return "mild";
  if (celsius < 35) return "hot";
  return "extreme";
}
function updateWeatherTheme(celsius) {
  document.body.dataset.weather = temperatureTheme(celsius);
}
function renderCurrent(place, data) {
  const current = data.current;
  const info = weatherInfo(current.weather_code);
  latestWeather = { place, data };
  updateWeatherTheme(current.temperature_2m);
  $("locationName").textContent = placeLabel(place);
  $("localDate").textContent = `Updated ${new Date(current.time).toLocaleString([], { weekday:"long", hour:"numeric", minute:"2-digit" })} · Local time`;
  $("conditionIcon").textContent = info[2];
  $("conditionText").textContent = info[0];
  $("temperature").innerHTML = `${displayTemperature(current.temperature_2m)}<span>°${currentUnit === "celsius" ? "C" : "F"}</span>`;
  $("feelsLike").textContent = `Feels like ${displayTemperature(current.apparent_temperature)}°`;
  $("weatherHeadline").textContent = info[0];
  $("weatherDescription").textContent = info[3];
  $("humidity").innerHTML = `${Math.round(current.relative_humidity_2m)}<small>%</small>`;
  $("wind").innerHTML = `${Math.round(current.wind_speed_10m)}<small> km/h</small>`;
  $("precipitation").innerHTML = `${Number(current.precipitation).toFixed(1)}<small> mm</small>`;
  $("uvIndex").textContent = latestForecast.daily.uv_index_max[0] ?? "—";
  statusMessage.textContent = `Showing live conditions for ${place.name}.`;
}
function renderForecast(daily) {
  latestForecast = { daily };
  const list = $("forecastList");
  list.innerHTML = "";
  daily.time.forEach((date, index) => {
    const info = weatherInfo(daily.weather_code[index]);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `forecast-day${index === activeForecastIndex ? " active" : ""}`;
    button.setAttribute("aria-label", `${formatDate(date,{weekday:"long"})}: ${info[0]}`);
    button.innerHTML = `<span class="day-name">${index === 0 ? "Today" : formatDate(date,{weekday:"short"})}</span>
      <span class="day-icon">${info[2]}</span>
      <span class="day-temp">${displayTemperature(daily.temperature_2m_max[index])}°</span>
      <span class="day-low">${displayTemperature(daily.temperature_2m_min[index])}°</span>`;
    button.addEventListener("click", () => selectForecastDay(index));
    list.appendChild(button);
  });
  selectForecastDay(0);
}
function selectForecastDay(index) {
  if (!latestForecast) return;
  activeForecastIndex = index;
  const d = latestForecast.daily;
  const info = weatherInfo(d.weather_code[index]);
  document.querySelectorAll(".forecast-day").forEach((el,i)=>el.classList.toggle("active",i===index));
  $("selectedDay").hidden = false;
  $("selectedDay").textContent = `${formatDate(d.time[index],{weekday:"long",month:"short",day:"numeric"})} · ${info[0]} · High ${displayTemperature(d.temperature_2m_max[index])}° / Low ${displayTemperature(d.temperature_2m_min[index])}° · Rain chance ${d.precipitation_probability_max[index] ?? 0}% · Expected rainfall ${Number(d.precipitation_sum[index] ?? 0).toFixed(1)} mm · Max wind ${Math.round(d.wind_speed_10m_max[index])} km/h`;
  // The main background follows the selected forecast day, not just today's conditions.
  updateWeatherTheme(index === 0 ? latestWeather.data.current.temperature_2m : (d.temperature_2m_max[index] + d.temperature_2m_min[index]) / 2);
  $("conditionIcon").textContent = info[2];
  $("conditionText").textContent = info[0];
  $("weatherHeadline").textContent = info[0];
  $("weatherDescription").textContent = info[3];
}
function renderAll(result) {
  latestForecast = { daily: result.data.daily };
  renderCurrent(result.place, result.data);
  renderForecast(result.data.daily);
  // Restore today's theme after rendering current conditions.
  updateWeatherTheme(result.data.current.temperature_2m);
}
const suggestionList = $("placeSuggestions");
let selectedPlace = null, suggestions = [], activeSuggestion = -1, searchTimer, requestId = 0;
function closeSuggestions() {
  suggestionList.hidden = true;
  cityInput.setAttribute("aria-expanded", "false");
  cityInput.removeAttribute("aria-activedescendant");
  activeSuggestion = -1;
}
function chooseSuggestion(index) {
  if (!suggestions[index]) return;
  selectedPlace = suggestions[index];
  cityInput.value = placeLabel(selectedPlace);
  ++requestId;
  closeSuggestions();
  form.requestSubmit();
}
function highlightSuggestion(index) {
  activeSuggestion = index;
  [...suggestionList.children].forEach((el,i)=>el.setAttribute("aria-selected",String(i===index)));
  if (index >= 0) {
    cityInput.setAttribute("aria-activedescendant", `place-option-${index}`);
    suggestionList.children[index]?.scrollIntoView({block:"nearest"});
  }
}
function showSuggestions(places) {
  suggestions = places;
  suggestionList.replaceChildren();
  activeSuggestion = -1;
  places.forEach((p,i)=>{
    const li = document.createElement("li");
    li.id = `place-option-${i}`;
    li.setAttribute("role","option"); li.setAttribute("aria-selected","false");
    const name = document.createElement("strong"); name.textContent = p.name;
    const detail = document.createElement("small"); detail.textContent = placeLabel(p);
    li.append(name,detail);
    li.addEventListener("click",()=>chooseSuggestion(i));
    suggestionList.appendChild(li);
  });
  suggestionList.hidden = !places.length;
  cityInput.setAttribute("aria-expanded",String(!!places.length));
}
cityInput.addEventListener("input",()=>{
  selectedPlace = null;
  const q = cityInput.value.trim(), id = ++requestId;
  clearTimeout(searchTimer); closeSuggestions();
  if (q.length < 2) return;
  searchTimer = setTimeout(async()=>{
    try { const places = await findPlaces(q); if (id === requestId) showSuggestions(places); }
    catch { if (id === requestId) closeSuggestions(); }
  }, 300);
});
cityInput.addEventListener("keydown",e=>{
  if (suggestionList.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    highlightSuggestion((activeSuggestion + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
  } else if (e.key === "Enter" && activeSuggestion >= 0) {e.preventDefault(); chooseSuggestion(activeSuggestion);}
  else if (e.key === "Escape") {++requestId; closeSuggestions();}
});
document.addEventListener("pointerdown",e=>{if (!e.target.closest(".search-wrap")) {++requestId; closeSuggestions();}});
cityInput.addEventListener("blur",()=>setTimeout(()=>{if (!suggestionList.contains(document.activeElement)) closeSuggestions();},150));
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  ++requestId; clearTimeout(searchTimer); closeSuggestions();
  const city = cityInput.value.trim();
  if (!city) return;
  setLoading(true);
  try {
    const result = await searchCity(city, selectedPlace);
    renderAll(result);
  } catch (error) {
    statusMessage.textContent = error.message;
    showToast(error.message);
  } finally {
    setLoading(false);
  }
});
$("unitToggle").addEventListener("click", () => {
  currentUnit = currentUnit === "celsius" ? "fahrenheit" : "celsius";
  $("unitToggle").innerHTML = currentUnit === "celsius" ? "°C <span>/</span> °F" : "°F <span>/</span> °C";
  if (latestWeather) {
    renderAll(latestWeather);
  }
});

// Load Chennai as a friendly first example. Users can search for any city.
(async function init() {
  cityInput.value = "Chennai";
  setLoading(true);
  try {
    const result = await searchCity("Chennai");
    renderAll(result);
  } catch (error) {
    statusMessage.textContent = "Search for a city to load its weather. Check your internet connection.";
  } finally {
    setLoading(false);
  }
})();
