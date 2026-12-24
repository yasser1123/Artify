import React from 'react';
import { TouchableOpacity, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

const TouchButton = ({ text, icon, func }) => {
  return (
    <TouchableOpacity
      role="button"
      className="bg-primary py-2 px-6 rounded-lg flex-row items-center font-plight"
      onPress={func}
    >
      <Ionicons name={icon} size={24} color="white" />
      <Text className="text-secondary text-lg ml-2 font-pregular">{text}</Text>
      
    </TouchableOpacity>
  );
};

export default TouchButton;
