import { useNavigation, useRoute } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import {
  ArrowLeft,
  Circle,
  Contrast,
  Download,
  Droplet,
  Filter,
  Grip,
  Image as ImageIcon,
  Radar,
  Redo,
  RotateCcw,
  Sun,
  Undo,
} from "lucide-react-native";
import React, { useRef, useState } from "react";
import { Dimensions, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import EngineView from "../components/EngineView";
import ImageView from "../components/Image";
import OptionButton from "../components/OptionButton";
import SliderPanel from "../components/SliderPanel";
import { useEditor } from "../src/editor/useEditor";
import { RANGES } from "../src/engine/settings";

const { width, height } = Dimensions.get("window");
const imageWidth = width;
const imageHeight = height - 400;

const TOOLS = [
  { id: "brightness", name: "Brightness", icon: Sun },
  { id: "contrast", name: "Contrast", icon: Contrast },
  { id: "saturation", name: "Saturation", icon: Droplet },
  { id: "sharpness", name: "Sharpness", icon: Droplet },
  { id: "filters", name: "Filters", icon: Filter },
  { id: "intensity", name: "Intensity", icon: Circle },
  { id: "threshold", name: "Threshold", icon: Radar },
  { id: "blur", name: "Blur", icon: Grip },
  { id: "rotate", name: "Rotate", icon: RotateCcw },
  { id: "original", name: "Original", icon: ImageIcon },
];

const FILTER_BUTTONS = [
  { id: "grayscale", name: "Grayscale" },
  { id: "sepia", name: "Sepia" },
  { id: "cool", name: "Cool" },
  { id: "warm", name: "Warm" },
  { id: "vintage", name: "Vintage" },
];

const BLUR_BUTTONS = [
  { id: "gaussian", name: "Gaussian" },
  { id: "bilateral", name: "Bilateral" },
];

const THRESHOLD_SLIDER = [0, 254]; // all the way to the left is off

// `style` brings the space between the buttons, which NativeWind gives to each child.
const HeaderButton = ({ name, icon: Icon, onPress, style }) => (
  <TouchableOpacity role="button" aria-label={name} disabled={!onPress} onPress={onPress} style={style}>
    <Icon size="24" color={onPress ? "#fff" : "#555"} />
  </TouchableOpacity>
);

const Editor = ({ imageUri }) => {
  const navigation = useNavigation();
  const engine = useRef(null);
  const { bridge, picture, settings, saving, ...editor } = useEditor(imageUri, engine);
  const [selectedTool, setSelectedTool] = useState(null);

  const pressTool = (id) => {
    if (id === "rotate") editor.change({ turns: (settings.turns + 1) % 4 });
    else if (id === "original") editor.reset();
    else setSelectedTool(selectedTool === id ? null : id);
  };

  // A second tap on the same button takes the effect away again.
  const optionButtons = (setting, options, className) =>
    options.map(({ id, name }) => (
      <OptionButton
        key={id}
        name={name}
        className={className}
        selected={settings[setting] === id}
        onPress={() => editor.change({ [setting]: settings[setting] === id ? null : id })}
      />
    ));

  const { threshold } = settings;
  const thresholdLevel = threshold === "auto" ? picture.level ?? 0 : threshold ?? 0;
  const thresholdFrom = (value) => ({ threshold: value === 0 ? null : value });

  return (
    <SafeAreaView className="flex-1 bg-black">
      <StatusBar style="light" backgroundColor="#000000" />
      <View className="h-20 flex-row justify-between items-center px-5 bg-neutral-900 rounded-b-3xl">
        <HeaderButton name="Back" icon={ArrowLeft} onPress={() => navigation.navigate("index")} />

        <View className="flex-row gap-5 items-center">
          <HeaderButton name="Undo" icon={Undo} onPress={editor.undo} />
          <HeaderButton name="Redo" icon={Redo} onPress={editor.redo} />
          <HeaderButton name="Save" icon={Download} onPress={saving ? null : editor.save} />
        </View>
      </View>

      <View className="flex-1 justify-center items-center bg-black">
        <ImageView picture={picture} width={imageWidth} height={imageHeight} />
      </View>

      <View className=" bg-neutral-900">
        {selectedTool in RANGES && (
          <SliderPanel
            key={selectedTool}
            name={TOOLS.find(({ id }) => id === selectedTool).name}
            range={RANGES[selectedTool]}
            value={editor.committed[selectedTool]}
            shown={settings[selectedTool]}
            onDrag={(value) => editor.drag({ [selectedTool]: value })}
            onDrop={(value) => editor.change({ [selectedTool]: value })}
          />
        )}

        {selectedTool === "threshold" && (
          <SliderPanel
            name="Threshold"
            range={THRESHOLD_SLIDER}
            value={thresholdLevel}
            shown={threshold === null ? "Off" : threshold === "auto" ? `Automatic (${thresholdLevel})` : threshold}
            onDrag={(value) => editor.drag(thresholdFrom(value))}
            onDrop={(value) => editor.change(thresholdFrom(value))}
          >
            <View className="flex-row justify-center mt-2">
              {optionButtons("threshold", [{ id: "auto", name: "Automatic" }], "w-28 mx-6")}
            </View>
          </SliderPanel>
        )}

        {selectedTool === "blur" && (
          <View className="px-5 pb-4 pt-2 flex items-center border-slate-300 border-b-2">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0">
              {optionButtons("blur", BLUR_BUTTONS, "w-28 mx-6")}
            </ScrollView>
          </View>
        )}

        {selectedTool === "filters" && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 10, paddingHorizontal: 5 }}
            className="flex-grow-0"
          >
            {optionButtons("filter", FILTER_BUTTONS, "w-24 mx-1")}
          </ScrollView>
        )}

        {/* Tools Bar Section */}
        <View className="pt-2 pb-4 bg-neutral-900 rounded-t-xl">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0">
            {TOOLS.map((tool) => (
              <TouchableOpacity
                key={tool.id}
                role="button"
                aria-selected={selectedTool === tool.id}
                className={`flex items-center w-24 justify-center py-5 p-3 mx-1 rounded-xl ${
                  selectedTool === tool.id ? "bg-primary" : ""
                }`}
                onPress={() => pressTool(tool.id)}
              >
                <tool.icon size={24} color="#ffffff" />
                <Text className="mt-2 text-xs text-center text-white">{tool.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>

      <EngineView ref={engine} onMessage={bridge.receive} onStopped={bridge.stopped} />
    </SafeAreaView>
  );
};

const ImageEditorScreen = () => {
  const imageUri = useRoute().params?.imageUri;
  if (!imageUri) {
    return (
      <SafeAreaView className="flex-1 justify-center items-center bg-black">
        <Text className="text-lg text-gray-600 text-center">No image selected.</Text>
      </SafeAreaView>
    );
  }
  // The key gives every photo an editor of its own, so nothing is left over from the last one.
  return <Editor key={imageUri} imageUri={imageUri} />;
};

export default ImageEditorScreen;
