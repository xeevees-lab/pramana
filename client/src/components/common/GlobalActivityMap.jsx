import { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Supercluster from 'supercluster';

// Fix default Leaflet asset paths if standard icons are referenced
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const REGIONS = [
  { id: 'world', name: 'Global', center: [20, 10], zoom: 2 },
  { id: 'americas', name: 'Americas', center: [25, -80], zoom: 3 },
  { id: 'europe', name: 'Europe', center: [50, 15], zoom: 4 },
  { id: 'middle_east', name: 'Middle East', center: [28, 45], zoom: 5 },
  { id: 'south_asia', name: 'South Asia', center: [22, 78], zoom: 4 },
  { id: 'east_asia', name: 'Asia-Pacific', center: [25, 115], zoom: 3 },
  { id: 'africa', name: 'Africa', center: [2, 20], zoom: 3 },
];

function formatTimeAgo(dateString) {
  if (!dateString) return 'recently';
  const diff = Date.now() - new Date(dateString).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function GlobalActivityMap({ events = [], activeCategory = 'all' }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const superclusterRef = useRef(null);

  const [viewMode, setViewMode] = useState('map'); // 'map' | 'list'
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [activeRegionId, setActiveRegionId] = useState('world');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Filter genuine geocoded events (lat and lng must be valid numbers)
  const geocodedEvents = useMemo(() => {
    return events.filter(
      (e) =>
        e.lat != null &&
        e.lng != null &&
        !isNaN(Number(e.lat)) &&
        !isNaN(Number(e.lng))
    );
  }, [events]);

  // Apply map-level category filter
  const displayedEvents = useMemo(() => {
    if (categoryFilter === 'all') return geocodedEvents;
    return geocodedEvents.filter(
      (e) => (e.category || '').toLowerCase() === categoryFilter.toLowerCase()
    );
  }, [geocodedEvents, categoryFilter]);

  // Available categories with counts for filter chips
  const categoryChips = useMemo(() => {
    const counts = {};
    geocodedEvents.forEach((e) => {
      const cat = (e.category || 'other').toLowerCase();
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const sorted = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([cat]) => cat);
    return ['all', ...sorted];
  }, [geocodedEvents]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (viewMode !== 'map' || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [22, 15],
        zoom: 2,
        minZoom: 2,
        maxZoom: 14,
        zoomControl: false,
        attributionControl: false,
        worldCopyJump: true,
      });

      // Esri World Light Gray Canvas — Premium, institutional intelligence basemap without watermarks
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 16,
        attribution: '&copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, DeLorme, NAVTEQ',
      }).addTo(map);

      // Esri Light Gray Reference Layer for crisp boundary and city typography
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 16,
      }).addTo(map);

      // Attribution in subtle lower right
      L.control.attribution({ position: 'bottomright', prefix: false })
        .addAttribution('&copy; Esri &copy; OSM')
        .addTo(map);

      // Zoom Control in top right
      L.control.zoom({ position: 'topright' }).addTo(map);

      const markersLayer = L.layerGroup().addTo(map);
      markersLayerRef.current = markersLayer;
      mapInstanceRef.current = map;
    }

    return () => {
      // Map cleanup handled when unmounting completely
    };
  }, [viewMode]);

  // Build Supercluster index whenever displayedEvents change
  useEffect(() => {
    const points = displayedEvents.map((ev) => ({
      type: 'Feature',
      properties: { ...ev },
      geometry: {
        type: 'Point',
        coordinates: [Number(ev.lng), Number(ev.lat)],
      },
    }));

    const supercluster = new Supercluster({
      radius: 45,
      maxZoom: 12,
    });
    supercluster.load(points);
    superclusterRef.current = supercluster;

    updateMapClusters();
  }, [displayedEvents]);

  // Function to render markers and clusters based on current map viewport
  const updateMapClusters = () => {
    const map = mapInstanceRef.current;
    const clusterIndex = superclusterRef.current;
    const markersLayer = markersLayerRef.current;

    if (!map || !clusterIndex || !markersLayer) return;

    markersLayer.clearLayers();

    const bounds = map.getBounds();
    const bbox = [
      bounds.getWest(),
      bounds.getSouth(),
      bounds.getEast(),
      bounds.getNorth(),
    ];
    const zoom = Math.floor(map.getZoom());

    const clusters = clusterIndex.getClusters(bbox, zoom);

    clusters.forEach((feature) => {
      const [lng, lat] = feature.geometry.coordinates;
      const isCluster = feature.properties.cluster;

      if (isCluster) {
        const count = feature.properties.point_count;
        const size = Math.min(48, Math.max(30, 26 + Math.log2(count) * 6));

        const clusterIcon = L.divIcon({
          html: `<div class="pramana-cluster-badge" style="width:${size}px; height:${size}px; line-height:${size}px;">${count}</div>`,
          className: 'pramana-cluster-wrapper',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker([lat, lng], { icon: clusterIcon });
        marker.on('click', () => {
          const expansionZoom = Math.min(
            clusterIndex.getClusterExpansionZoom(feature.properties.cluster_id),
            12
          );
          map.flyTo([lat, lng], expansionZoom, { duration: 0.8 });
        });
        marker.addTo(markersLayer);
      } else {
        const ev = feature.properties;
        const severity = ev.severity || 'normal';

        const singleIcon = L.divIcon({
          html: `
            <div class="pramana-map-marker pramana-marker--${severity}">
              <span class="marker-pulse-ring"></span>
              <span class="marker-core-dot"></span>
            </div>
          `,
          className: 'pramana-marker-wrapper',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          popupAnchor: [0, -11],
        });

        const marker = L.marker([lat, lng], { icon: singleIcon });

        // Informative editorial popup with real data
        const popupContent = `
          <div class="pramana-map-popup">
            <div class="popup-eyebrow">
              <span class="popup-category">${(ev.category || 'World').toUpperCase()}</span>
              <span class="popup-status status--${severity}">${(ev.status || 'Developing').toUpperCase()}</span>
            </div>
            <h4 class="popup-title">
              <a href="/event/${ev.id}">${escapeHtml(ev.title || 'Untitled Event')}</a>
            </h4>
            <div class="popup-details">
              <span class="popup-location">📍 ${escapeHtml(ev.location_name || ev.country_code || 'Geographic Signal')}</span>
              <span class="popup-separator">·</span>
              <span class="popup-time">${formatTimeAgo(ev.last_updated_at || ev.created_at)}</span>
            </div>
            <div class="popup-footer">
              <span class="popup-sources">📰 ${ev.source_count || 1} independent source(s)</span>
              <a href="/event/${ev.id}" class="popup-action-btn">Open Dossier →</a>
            </div>
          </div>
        `;

        marker.bindPopup(popupContent, {
          maxWidth: 290,
          className: 'pramana-custom-popup',
        });

        marker.on('click', () => {
          setSelectedEvent(ev);
        });

        marker.addTo(markersLayer);
      }
    });
  };

  // Re-cluster on map movements
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    map.on('moveend', updateMapClusters);
    return () => {
      map.off('moveend', updateMapClusters);
    };
  }, []);

  // Handle Region Quick Navigation
  const handleRegionClick = (region) => {
    setActiveRegionId(region.id);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo(region.center, region.zoom, { duration: 1.0 });
    }
  };

  // Safe HTML escaper for popup templates
  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Summary counts
  const unmappedCount = Math.max(0, events.length - geocodedEvents.length);

  return (
    <div className="global-activity-card">
      {/* 1. Header & Controls */}
      <div className="global-activity-header">
        <div>
          <div className="global-activity-label">GEOGRAPHIC INTELLIGENCE</div>
          <h3 className="global-activity-title">Global Activity Map</h3>
        </div>

        <div className="global-activity-controls">
          <span className="global-activity-badge" title="Genuinely geocoded events plotted on map">
            {displayedEvents.length} Plotted {unmappedCount > 0 && `· ${unmappedCount} unmapped`}
          </span>

          <div className="global-activity-tabs" role="tablist">
            <button
              type="button"
              className={`global-activity-tab ${viewMode === 'map' ? 'active' : ''}`}
              onClick={() => setViewMode('map')}
              aria-label="Interactive Map View"
            >
              Interactive Map
            </button>
            <button
              type="button"
              className={`global-activity-tab ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              aria-label="Regional Table View"
            >
              Regional List
            </button>
          </div>
        </div>
      </div>

      {/* 2. Interactive Map View */}
      {viewMode === 'map' ? (
        <div className="map-view-wrapper">
          {/* Quick Region Navigation Bar */}
          <div className="map-region-toolbar" role="toolbar" aria-label="Region Quick Jump">
            <span className="toolbar-label">REGIONS:</span>
            {REGIONS.map((reg) => (
              <button
                key={reg.id}
                type="button"
                className={`region-nav-pill ${activeRegionId === reg.id ? 'active' : ''}`}
                onClick={() => handleRegionClick(reg)}
              >
                {reg.name}
              </button>
            ))}
          </div>

          {/* Category Filter Chips Bar */}
          <div className="map-category-toolbar" role="toolbar" aria-label="Map Category Filter">
            <span className="toolbar-label">TOPIC:</span>
            {categoryChips.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-nav-pill ${categoryFilter === cat ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat === 'all' ? 'All Plotted' : cat.charAt(0).toUpperCase() + cat.slice(1)}
              </button>
            ))}
          </div>

          {/* Leaflet Map Canvas */}
          <div className="leaflet-map-host" ref={mapContainerRef} />

          {/* Selected Event Inspection Dossier Card */}
          {selectedEvent && (
            <div className="map-selected-dossier-card">
              <div className="dossier-card-left">
                {selectedEvent.image_url ? (
                  <img
                    src={selectedEvent.image_url}
                    alt=""
                    className="dossier-card-image"
                    loading="lazy"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                    }}
                  />
                ) : null}
                <div
                  className="dossier-card-fallback-thumb"
                  style={{ display: selectedEvent.image_url ? 'none' : 'flex' }}
                >
                  <span>◈</span>
                </div>
              </div>

              <div className="dossier-card-content">
                <div className="dossier-card-tags">
                  <span className="dossier-tag-cat">{(selectedEvent.category || 'World').toUpperCase()}</span>
                  <span className="dossier-tag-loc">
                    📍 {selectedEvent.location_name || selectedEvent.country_code || 'Geographic Signal'}
                  </span>
                  <span className="dossier-tag-time">
                    {formatTimeAgo(selectedEvent.last_updated_at || selectedEvent.created_at)}
                  </span>
                </div>

                <h4 className="dossier-card-title">
                  <Link to={`/event/${selectedEvent.id}`}>{selectedEvent.title}</Link>
                </h4>

                <p className="dossier-card-summary">
                  {selectedEvent.summary
                    ? selectedEvent.summary.slice(0, 160) + (selectedEvent.summary.length > 160 ? '...' : '')
                    : 'Living intelligence dossier tracking independent verified reporting.'}
                </p>

                <div className="dossier-card-actions">
                  <span className="dossier-sources-count">
                    {selectedEvent.source_count || 1} independent source(s) reporting
                  </span>
                  <div className="dossier-action-buttons">
                    <Link to={`/event/${selectedEvent.id}`} className="btn-dossier-open">
                      Open Event Dossier &rarr;
                    </Link>
                    <button
                      type="button"
                      className="btn-dossier-close"
                      onClick={() => setSelectedEvent(null)}
                      aria-label="Dismiss inspector"
                    >
                      Close ✕
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* 3. Regional Breakdown List View */
        <div className="global-activity-list-container">
          <table className="global-activity-table">
            <thead>
              <tr>
                <th>LOCATION</th>
                <th>COORDINATES</th>
                <th>CATEGORY</th>
                <th>DOSSIER HEADLINE</th>
                <th>SOURCES</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {geocodedEvents.slice(0, 12).map((ev) => (
                <tr key={ev.id} className="active-row">
                  <td className="region-name-cell">
                    <span className="status-indicator active" />
                    <strong>{ev.location_name || ev.country_code || 'Global Signal'}</strong>
                  </td>
                  <td style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-ink-muted)' }}>
                    {Number(ev.lat).toFixed(2)}°, {Number(ev.lng).toFixed(2)}°
                  </td>
                  <td>
                    <span className="brief-cat">{(ev.category || 'General').toUpperCase()}</span>
                  </td>
                  <td className="region-signal-cell">
                    <Link to={`/event/${ev.id}`} className="region-signal-title">
                      {ev.title}
                    </Link>
                  </td>
                  <td>
                    <strong>{ev.source_count || 1}</strong>
                  </td>
                  <td>
                    <Link to={`/event/${ev.id}`} className="btn-table-link">
                      View Dossier &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
