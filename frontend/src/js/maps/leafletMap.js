import { MAP_CONFIG } from "./mapConfig.js";

function createCategoryIcon(categoryKey) {
  const meta =
    MAP_CONFIG.markerCategories[categoryKey] || MAP_CONFIG.markerCategories.public_station;

  return L.divIcon({
    className: "spaceshare-marker",
    html: `<span style="
      display: inline-block;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: ${meta.color};
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    "></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -8]
  });
}

function formatPopupHtml(item) {
  const categoryMeta =
    MAP_CONFIG.markerCategories[item.category] || MAP_CONFIG.markerCategories.public_station;
  const sourceText = item.source || "Unknown source";
  const updatedText = item.lastUpdated || "Last updated time not provided";
  const detailsHref = item.detailsUrl || `#listing-${encodeURIComponent(item.id || "item")}`;

  return `
    <div style="min-width: 190px; font-family: system-ui, sans-serif; line-height: 1.4;">
      <div style="font-size: 11px; font-weight: 700; color: ${categoryMeta.color}; text-transform: uppercase;">
        ${categoryMeta.label}
      </div>
      <div style="font-size: 14px; font-weight: 700; margin: 2px 0 4px;">
        ${item.title || "Unnamed Location"}
      </div>
      <div style="font-size: 12px; color: #4b5563; margin-bottom: 6px;">
        ${item.address || ""}
      </div>
      <div style="font-size: 11px; color: #374151;">
        <strong>Source:</strong> ${sourceText}
      </div>
      <div style="font-size: 11px; color: #374151; margin-bottom: 8px;">
        <strong>Updated:</strong> ${updatedText}
      </div>
      <a href="${detailsHref}" style="font-size: 12px; font-weight: 600; color: #1d4ed8;">
        View details →
      </a>
    </div>
  `;
}

export class SpaceShareMap {
  constructor(containerId, options = {}) {
    this.containerId = containerId;
    this.map = null;
    this.markerLayer = null;
    this.userLocationMarker = null;
    this.options = options;
  }

  init() {
    if (this.map) {
      return this.map;
    }

    const container = document.getElementById(this.containerId);
    if (!container) {
      throw new Error(`Map container #${this.containerId} not found.`);
    }

    this.map = L.map(this.containerId, {
      center: this.options.center || MAP_CONFIG.defaultCenter,
      zoom: this.options.zoom || MAP_CONFIG.defaultZoom,
      minZoom: MAP_CONFIG.minZoom,
      maxZoom: MAP_CONFIG.maxZoom
    });

    L.tileLayer(MAP_CONFIG.tileUrl, MAP_CONFIG.tileOptions).addTo(this.map);
    this.markerLayer = L.layerGroup().addTo(this.map);

    return this.map;
  }

  setMarkers(items = []) {
    if (!this.map) {
      this.init();
    }

    this.markerLayer.clearLayers();

    items.forEach((item) => {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        return;
      }

      const marker = L.marker([lat, lng], {
        icon: createCategoryIcon(item.category),
        title: item.title || "Location"
      });

      marker.bindPopup(formatPopupHtml(item));
      marker.addTo(this.markerLayer);
    });
  }

  focusLocation(lat, lng, zoom = 14) {
    if (!this.map) {
      this.init();
    }
    this.map.setView([Number(lat), Number(lng)], zoom);
  }

  requestUserLocation(onSuccess, onError) {
    if (!this.map) {
      this.init();
    }

    if (!navigator.geolocation) {
      onError?.("Geolocation is not supported by this browser.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        this.focusLocation(latitude, longitude, 14);

        if (this.userLocationMarker) {
          this.map.removeLayer(this.userLocationMarker);
        }

        this.userLocationMarker = L.circleMarker([latitude, longitude], {
          radius: 8,
          color: "#ffffff",
          weight: 2,
          fillColor: "#0ea5e9",
          fillOpacity: 1
        })
          .bindPopup("Your current location")
          .addTo(this.map);

        onSuccess?.({ latitude, longitude });
      },
      (err) => {
        let message = "Unable to retrieve your location.";
        if (err.code === err.PERMISSION_DENIED) {
          message = "Location permission was denied. Use manual location search instead.";
        } else if (err.code === err.TIMEOUT) {
          message = "Location request timed out. Try again or search manually.";
        }
        onError?.(message);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  destroy() {
    if (this.map) {
      this.map.remove();
      this.map = null;
      this.markerLayer = null;
      this.userLocationMarker = null;
    }
  }
}