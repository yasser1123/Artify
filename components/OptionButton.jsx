import React from "react";
import { Text, TouchableOpacity } from "react-native";

// NativeWind turns the className of a component into a style, so the size arrives as `style`.
const OptionButton = ({ name, selected, onPress, style }) => (
  <TouchableOpacity
    role="button"
    aria-selected={selected}
    onPress={onPress}
    className={`flex items-center justify-center py-5 rounded-md ${selected ? "bg-primary" : "bg-neutral-700"}`}
    style={[style, { borderWidth: 1, borderColor: selected ? "#1E90FF" : "#333" }]}
  >
    <Text className={`text-xs text-center ${selected ? "text-white" : "text-gray-200"}`}>{name}</Text>
  </TouchableOpacity>
);

export default OptionButton;
