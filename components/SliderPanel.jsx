import Slider from "@react-native-community/slider";
import React from "react";
import { Text, View } from "react-native";

// `value` is where the thumb stands when nobody touches it, `shown` is the text under it.
const SliderPanel = ({ name, range: [low, high], value, shown, onDrag, onDrop, children }) => (
  <View className="px-5 pb-4">
    <Text className="text-white text-center mb-2">{name}</Text>
    <Slider
      aria-label={name}
      style={{ width: "100%", height: 40 }}
      minimumValue={low}
      maximumValue={high}
      step={1}
      value={value}
      onValueChange={onDrag}
      onSlidingComplete={onDrop}
      minimumTrackTintColor="#FFFFFF"
      maximumTrackTintColor="#000000"
      thumbTintColor="#0000FF"
    />
    <Text className="text-white text-center mt-2">Value: {shown}</Text>
    {children}
  </View>
);

export default SliderPanel;
