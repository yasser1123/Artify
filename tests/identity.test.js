/** @jest-environment node */
import fs from "fs";
import path from "path";
import { expo } from "../app.json";

// `expo run` uses the android and ios folders as they are and does not copy app.json into them,
// so this checks that they still say the same.
const read = (...file) => fs.readFileSync(path.join(__dirname, "..", ...file), "utf8");
const id = "io.github.yasser1123.artify";

test("app.json has one identity for both phones", () => {
  expect([expo.name, expo.scheme, expo.android.package, expo.ios.bundleIdentifier]).toEqual(["Artify", "artify", id, id]);
});

test("the Android project has it too", () => {
  const gradle = read("android", "app", "build.gradle");
  expect(gradle).toContain(`applicationId '${id}'`);
  expect(gradle).toContain(`namespace '${id}'`);
  expect(read("android", "app", "src", "main", "java", ...id.split("."), "MainActivity.kt")).toContain(`package ${id}`);
  expect(read("android", "app", "src", "main", "res", "values", "strings.xml")).toContain(">Artify<");
  const manifest = read("android", "app", "src", "main", "AndroidManifest.xml");
  expect(manifest).toContain('android:scheme="artify"');
  expect(manifest).toContain('android:screenOrientation="portrait"');
  expect(manifest).toContain('android:requestLegacyExternalStorage="true"'); // Android 10 cannot save without it
});

test("the iPhone project has it too, with a reason for every permission it asks for", () => {
  const project = read("ios", "photoeditor.xcodeproj", "project.pbxproj");
  const ids = project.match(/PRODUCT_BUNDLE_IDENTIFIER = .*;/g);
  expect(new Set(ids)).toEqual(new Set([`PRODUCT_BUNDLE_IDENTIFIER = ${id};`]));
  const info = read("ios", "photoeditor", "Info.plist");
  const [, picker] = expo.plugins.find(([name]) => name === "expo-image-picker");
  const [, library] = expo.plugins.find(([name]) => name === "expo-media-library");
  for (const [key, text] of [
    ["CFBundleDisplayName", "Artify"],
    ["NSCameraUsageDescription", picker.cameraPermission],
    ["NSPhotoLibraryUsageDescription", library.photosPermission],
    ["NSPhotoLibraryAddUsageDescription", library.savePhotosPermission],
  ]) {
    expect(info.replace(/\s+/g, " ")).toContain(`<key>${key}</key> <string>${text}</string>`);
  }
  expect(info).toContain("<string>artify</string>");
});
