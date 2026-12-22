# Wear OS module proguard rules.
# Keep kotlinx.serialization model classes used for watch plan parsing.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class com.improvitinerary.wear.**$$serializer { *; }
-keepclassmembers class com.improvitinerary.wear.** { *** Companion; }
-keepclasseswithmembers class com.improvitinerary.wear.** { kotlinx.serialization.KSerializer serializer(...); }
