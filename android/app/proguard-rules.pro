# Keep Kotlinx Serialization models and WebRTC classes
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.perudo.game.model.**$$serializer { *; }
-keepclassmembers class com.perudo.game.model.** {
    *** Companion;
}
-keep class org.webrtc.** { *; }
