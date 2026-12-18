import { useEffect, useState } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const INDIA_CENTER = [20.5937, 78.9629]
const pinIcon = L.divIcon({ className: 'delivery-map-pin', html: '<span></span>', iconSize: [26, 34], iconAnchor: [13, 28] })

const roundedLocation = (latitude, longitude) => ({
  latitude: Number(latitude.toFixed(5)),
  longitude: Number(longitude.toFixed(5)),
})

function MapClick({ onChange }) {
  useMapEvents({
    click({ latlng }) {
      onChange(roundedLocation(latlng.lat, latlng.lng))
    },
  })
  return null
}

function Recenter({ location }) {
  const map = useMap()
  const latitude = location?.latitude
  const longitude = location?.longitude
  useEffect(() => {
    if (latitude !== undefined && longitude !== undefined) map.flyTo([latitude, longitude], 16, { duration: 0.4 })
  }, [latitude, longitude, map])
  return null
}

export default function AddressMapPicker({ location, onChange, readOnly = false }) {
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const center = location ? [location.latitude, location.longitude] : INDIA_CENTER
  const changeLocation = (nextLocation) => {
    setLocationError('')
    onChange(nextLocation)
  }

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('Location access is not available in this browser. You can still place the pin on the map.')
      return
    }
    setLocationError('')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        changeLocation(roundedLocation(coords.latitude, coords.longitude))
        setLocating(false)
      },
      (error) => {
        setLocationError(error.code === 1
          ? 'Location permission was denied. Allow it in your browser settings, or place the pin manually.'
          : error.code === 3
            ? 'Finding your location timed out. Try again or place the pin manually.'
            : 'Your current location could not be determined. Try again or place the pin manually.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    )
  }

  return (
    <section className="address-map" aria-label="Delivery location">
      <div className="address-map-head">
        <div>
          <strong>Delivery pin (optional)</strong>
          <p>Pin the delivery entrance. Keep the house, street and area details in the address fields.</p>
        </div>
        {!readOnly && <button className="btn btn-ghost" type="button" onClick={useCurrentLocation} disabled={locating}>{locating ? 'Finding location…' : 'Use current location'}</button>}
      </div>
      {locationError && <p className="address-map-error" role="alert">{locationError}</p>}
      <div className="address-map-frame">
        <MapContainer center={center} zoom={location ? 16 : 5} scrollWheelZoom={false} className="address-map-canvas" aria-label="Map for choosing a delivery pin">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Recenter location={location} />
          {!readOnly && <MapClick onChange={changeLocation} />}
          {location && <Marker position={[location.latitude, location.longitude]} icon={pinIcon} draggable={!readOnly} title="Delivery pin" eventHandlers={!readOnly ? {
            dragend: (event) => {
              const { lat, lng } = event.target.getLatLng()
              changeLocation(roundedLocation(lat, lng))
            },
          } : undefined} />}
        </MapContainer>
      </div>
      <p className="address-map-status" aria-live="polite">
        {location
          ? `Pin saved: ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
          : readOnly ? 'No precise map pin saved for this address.' : 'Tap or click the map to place a pin, or use your current location.'}
      </p>
      <p className="address-map-attribution-note">Map tiles by OpenStreetMap contributors. The map pin is saved with your address and shared with the store for delivery.</p>
    </section>
  )
}
