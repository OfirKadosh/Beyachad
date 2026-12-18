import { View } from "react-native";
export function DocumentPreview({
  url,
  name,
  mime,
}: {
  url: string;
  name: string;
  mime: string;
}) {
  if (mime.startsWith("image/")) {
    return (
      <img
        src={url}
        alt={name}
        referrerPolicy="no-referrer"
        style={{
          display: "block",
          width: "100%",
          height: "auto",
          maxHeight: "65vh",
          objectFit: "contain",
          alignSelf: "center",
        }}
      />
    );
  }
  return (
    <View style={{ height: 460, borderRadius: 16, overflow: "hidden" }}>
      <iframe
        title={`תצוגת מסמך: ${name}`}
        src={url}
        referrerPolicy="no-referrer"
        sandbox="allow-downloads"
        style={{
          width: "100%",
          height: "100%",
          border: 0,
          background: "white",
        }}
      />
    </View>
  );
}
