import React, { useState } from "react";
import { Image, View } from "react-native";

// Shows the picture. While a new one loads the last one stays, so nothing flickers when a slider moves.
const ImageView = ({ picture, width, height }) => {
  const [shown, setShown] = useState(picture);
  const layers = shown.id === picture.id ? [picture] : [shown, picture];

  return (
    <View testID="picture" style={{ width, height }} className="justify-center items-center">
      {layers.map((layer) => (
        <Image
          key={layer.id}
          source={{ uri: layer.uri }}
          onLoad={() => layer.id === picture.id && setShown(picture)}
          fadeDuration={0}
          style={{ width, height, position: "absolute" }}
          className="rounded-lg"
          resizeMode="contain"
        />
      ))}
    </View>
  );
};

export default ImageView;
