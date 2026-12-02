import { type ReactNode, useMemo, useRef } from "react";
import {
  Animated,
  PanResponder,
  type StyleProp,
  type ViewStyle,
} from "react-native";

const TRIGGER = 56;
const MAX = 96;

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

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) + 6,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) + 6,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderMove: (_, g) => {
          translateX.setValue(Math.min(MAX, Math.max(0, g.dx)));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx > TRIGGER || g.vx > 0.45) onReply();
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 5,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [onReply, translateX]
  );

  return (
    <Animated.View
      {...pan.panHandlers}
      collapsable={false}
      style={[{ alignSelf: "stretch", transform: [{ translateX }] }, style]}
    >
      {children}
    </Animated.View>
  );
}
