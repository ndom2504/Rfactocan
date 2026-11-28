const React = require("react");
const { View } = require("react-native");

function MapView({ children, style }) {
  return React.createElement(View, { style }, children);
}

const Camera = React.forwardRef(function Camera(_props, ref) {
  React.useImperativeHandle(ref, () => ({
    fitBounds() {},
  }));
  return null;
});

function LineLayer() {
  return null;
}

function ShapeSource({ children }) {
  return children ?? null;
}

function MarkerView({ children }) {
  return children ?? null;
}

function setAccessToken() {}

const Mapbox = { setAccessToken };

module.exports = {
  __esModule: true,
  default: Mapbox,
  Mapbox,
  Camera,
  LineLayer,
  MapView,
  MarkerView,
  ShapeSource,
  setAccessToken,
};
