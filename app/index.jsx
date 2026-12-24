import { useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { ImageBackground, Text, View } from "react-native";
import TouchButton from "../components/TouchButton";
import { notify } from "../src/platform/notify";
import { maySave, preparePhoto, saveFile } from "../src/platform/photos";

export default function App() {
  const image = require("../assets/New.jpg");
  const navigation = useNavigation();

  const openEditor = async (photo) => {
    try {
      navigation.navigate("ImageEditorScreen", { imageUri: await preparePhoto(photo) });
    } catch (error) {
      console.error("Open error:", error);
      notify("Error", "This photo could not be opened.");
    }
  };

  // Request permission to access the camera
  const requestCameraPermission = async () => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) notify("Permission Denied", "Camera permission is required to use the camera.");
    return granted;
  };

  // Request permission to add photos to the gallery
  const requestSavePermission = async () => {
    const granted = await maySave();
    if (!granted) notify("Permission Denied", "Media library permission is required to save photos.");
    return granted;
  };

  // Function to open camera and save the photo to the gallery
  const openCamera = async () => {
    if (!(await requestCameraPermission()) || !(await requestSavePermission())) return;
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, // Capture only images
      quality: 1, // Set the quality of the image
    });
    if (result.canceled) return;
    const [photo] = result.assets;
    await openEditor(photo);
    try {
      await saveFile(photo.uri);
      notify("Photo Saved", "Your photo has been saved to the gallery.");
    } catch (error) {
      console.error("Save error:", error);
      notify("Error", "Your photo could not be saved to the gallery.");
    }
  };

  // Function to open gallery
  const openGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (result.canceled) notify("No image selected");
    else await openEditor(result.assets[0]);
  };

  return (
    <View className="flex-1">
      <ImageBackground
        source={image}
        className="w-full h-full items-center justify-center"
        resizeMode="cover"
      >
        <View className="h-3/6 py-2 px-4 gap-28 ">
          <View className="w-screen flex-column items-center">
            <Text className="text-2xl text-primary-100 pt-1 font-psemibold items-center">
              Welcome to{" "}
              <Text className="font-PCregular text-primary">Artify</Text>
            </Text>
            <Text className="text-primary-200 font-plight text-xs">
              Art in every pixel.
            </Text>
          </View>

          {/* Buttons Section */}
          <View className="w-screen flex-row justify-around">
            {/* Camera Button */}
            <TouchButton
              text="Camera"
              icon="camera-outline"
              func={openCamera}
            />

            {/* Gallery Button */}
            <TouchButton
              text="Gallery"
              icon="image-outline"
              func={openGallery}
            />
          </View>
        </View>
        <StatusBar style="light" />
      </ImageBackground>
    </View>
  );
}
