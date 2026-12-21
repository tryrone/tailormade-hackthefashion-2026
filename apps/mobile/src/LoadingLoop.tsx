import React from 'react';
import { StyleSheet } from 'react-native';
import LottieView from 'lottie-react-native';
import stitch from '../assets/animations/loading-stitch.json';

export function LoadingLoop() {
  return <LottieView source={stitch} style={StyleSheet.absoluteFill} autoPlay loop />;
}
