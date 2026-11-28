import { type ReactNode, useMemo, useRef } from "react";
import {
  Animated,
  PanResponder,
  type StyleProp,
  type ViewStyle,
} from "react-native";

const TRIGGER = 64;
const MAX = 108;

export function SwipeToReply({
  onReply,
  children,
  style,
}: {
  onReply: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const triggered = useRef(false);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.35,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dx > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
        onPanResponderGrant: () => {
          triggered.current = false;
        },
        onPanResponderMove: (_, g) => {
          const x = Math.min(MAX, Math.max(0, g.dx));
          translateX.setValue(x);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx > TRIGGER || g.vx > 0.6) {
            triggered.current = true;
            onReply();
          }
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 6,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [onReply, translateX]
  );

  return (
    <Animated.View
      {...pan.panHandlers}
      collapsable={false}
      style={[{ width: "100%", transform: [{ translateX }] }, style]}
    >
      {children}
    </Animated.View>
  );
}
