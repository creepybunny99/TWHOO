import React, { useState, useEffect } from 'react';
import './WeatherWidget.css';

const WeatherWidget = () => {
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);

  // Orlando, FL Coordinates
  const LAT = 28.5383;
  const LON = -81.3792;

  useEffect(() => {
    const fetchWeather = async () => {
      try {
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&temperature_unit=fahrenheit&timezone=auto`
        );
        const data = await response.json();
        setWeather(data.current);
        setLoading(false);
      } catch (error) {
        console.error("Weather fetch failed:", error);
        setLoading(false);
      }
    };

    fetchWeather();
    const interval = setInterval(fetchWeather, 300000); // Update every 5 mins
    return () => clearInterval(interval);
  }, []);

  const getWeatherIcon = (code) => {
    if (code === 0) return '☀️';
    if (code <= 3) return '☁️';
    if (code >= 51 && code <= 67) return '🌧️';
    if (code >= 80 && code <= 82) return '🌧️';
    if (code >= 95) return '⛈️';
    return '☁️';
  };

  if (loading) return (
    <div className="weather-badge glass-card" style={{ padding: '12px 24px', borderRadius: '40px', opacity: 0.6 }}>
      Syncing Florida Sky...
    </div>
  );

  return (
    <div className="weather-badge glass-card weather-widget-premium">
      <div className="weather-main-info">
        <span className="weather-icon-large">{getWeatherIcon(weather.weather_code)}</span>
        <div className="weather-text-block">
          <span className="weather-location">ORLANDO</span>
          <span className="weather-temp">{Math.round(weather.temperature_2m)}°F</span>
        </div>
      </div>
      <div className="weather-details-row">
        <div className="weather-stat">
          <span className="stat-label">HUM</span>
          <span className="stat-value">{Math.round(weather.relative_humidity_2m)}%</span>
        </div>
        <div className="weather-stat">
          <span className="stat-label">WIND</span>
          <span className="stat-value">{Math.round(weather.wind_speed_10m)} mph</span>
        </div>
      </div>
    </div>
  );
};

export default WeatherWidget;
