import React from "react";
import { Text, TouchableOpacity } from "react-native";

const OptionButton = ({ name, selected, onPress, className }) => (
  <TouchableOpacity
    role="button"
    aria-selected={selected}
    onPress={onPress}
    className={`flex items-center justify-center py-5 rounded-md ${className} ${
      selected ? "bg-primary" : "bg-neutral-700"
    }`}
    style={{ borderWidth: 1, borderColor: selected ? "#1E90FF" : "#333" }}
  >
    <Text className={`text-xs text-center ${selected ? "text-white" : "text-gray-200"}`}>{name}</Text>
  </TouchableOpacity>
);

export default OptionButton;
