export const MAP_CONFIG = {
  defaultCenter: [28.6139, 77.209], // New Delhi / Delhi NCR
  defaultZoom: 12,
  minZoom: 4,
  maxZoom: 19,
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  tileOptions: {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
  },
  markerCategories: {
    public_station: {
      label: "Public EV Station",
      color: "#16a34a"
    },
    private_charger: {
      label: "Private SpaceShare Charger",
      color: "#2563eb"
    },
    parking_listing: {
      label: "Parking Listing",
      color: "#d97706"
    }
  }
};