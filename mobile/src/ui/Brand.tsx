import { Image, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { S } from "../strings";
import { color, font } from "../theme";
import { PAD, T } from "./parts";

/** The open cycle mark and the name, above every screen. It also keeps content clear of the clock and the camera. */
export function Brand() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: color.paper }}>
      <View accessible accessibilityLabel={S.appName} style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: PAD, paddingVertical: 5 }}>
        <Image source={require("../../assets/icons/mark.png")} style={{ width: 26, height: 25.5 }} />
        <T maxFontSizeMultiplier={1.5} style={{ fontFamily: font.medium, fontSize: 16 }}>
          {S.appName}
        </T>
      </View>
    </View>
  );
}
