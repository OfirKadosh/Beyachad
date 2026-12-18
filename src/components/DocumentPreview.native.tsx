import { Image, useWindowDimensions } from "react-native";

export function DocumentPreview({
  url,
  name,
}: {
  url: string;
  name: string;
  mime: string;
}) {
  const { height } = useWindowDimensions();
  return (
    <Image
      source={{ uri: url }}
      accessibilityLabel={name}
      resizeMode="contain"
      style={{ width: "100%", height: height * 0.65 }}
    />
  );
}
