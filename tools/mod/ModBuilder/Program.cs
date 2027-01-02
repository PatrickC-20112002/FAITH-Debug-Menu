// Add our persistent debug controller to the loading room in FAITH v1.7.
// Append the new resources so the existing asset indexes stay the same.
// The game bytecode uses those indexes, so they cannot move.
using System.Text.RegularExpressions;
using UndertaleModLib;
using UndertaleModLib.Compiler;
using UndertaleModLib.Models;

const string ObjectName = "obj_mod_debug", RoomName = "rm_UT_initLoad";

if (args.Length != 4)
{
    Console.Error.WriteLine("Usage: ModBuilder <input data.win> <folder of GML events> <folder of GML scripts> <output data.win>");
    return 2;
}

byte[] source = File.ReadAllBytes(args[0]);
UndertaleData data = Read(source);

// Check that the library can read and write the original without changing it.
if (!Write(data).AsSpan().SequenceEqual(source)) return Fail("Unmodified round trip is not byte-identical.");
if (data.GameObjects.ByName(ObjectName) != null) return Fail("The input already contains the debug menu.");
var before = new Counts(data);

// Every call to a built-in function goes through one entry in the function
// table, which is resolved by name. Renaming the entry redirects all of the
// game's calls without touching its code. Do this before compiling our GML:
// the compiler then adds a new entry for the original name, so only our own
// code still reaches the real function.
var calls = new Dictionary<string, int>();
foreach (string name in Gate.Functions)
{
    var entry = data.Functions.ByName(name);
    if (entry == null) return Fail($"The game does not use {name}.");
    var uses = data.Code.SelectMany(c => c.Instructions).Where(i => i.ValueFunction == entry).ToList();
    if (uses.Any(i => i.Kind != UndertaleInstruction.Opcode.Call || i.ArgumentsCount != 2)) return Fail($"{name} is used in an unexpected way.");
    calls[name] = uses.Count;
    Gate.Rename(data, entry, Gate.Wrapper(name));
}

// Use UndertaleModTool event names: Step_0 is Step, Step_1 is Begin Step
// and Draw_64 is Draw GUI. The importer attaches the GML using these names.
var files = Directory.GetFiles(args[1], "*.gml").Order(StringComparer.Ordinal).ToList();
if (files.Count == 0) return Fail("No GML files found.");
var scriptFiles = Directory.GetFiles(args[2], "*.gml").Order(StringComparer.Ordinal).ToList();
var debugObject = new UndertaleGameObject
{
    Name = data.Strings.MakeString(ObjectName),
    Persistent = true,
    Visible = true,
    Managed = true
};
data.GameObjects.Add(debugObject);
var import = new CodeImportGroup(data) { AutoCreateAssets = true };
foreach (string file in files)
    import.QueueReplace($"gml_Object_{ObjectName}_{Path.GetFileNameWithoutExtension(file)}", File.ReadAllText(file).ReplaceLineEndings("\n"));
foreach (string file in scriptFiles)
    import.QueueReplace($"gml_GlobalScript_{Path.GetFileNameWithoutExtension(file)}", File.ReadAllText(file).ReplaceLineEndings("\n"));
import.Import();

// Match the layout of the game's own scripts. The importer stores script
// functions in instance type -6, but this GameMaker version uses -1 (self), and
// it leaves out the asset entry for the script file.
foreach (string file in scriptFiles)
{
    string name = Path.GetFileNameWithoutExtension(file);
    var root = data.Code.ByName("gml_GlobalScript_" + name);
    for (int i = 1; i < root.Instructions.Count; i++)
        if (Gate.IsFunctionStore(root.Instructions, i)) root.Instructions[i - 1].ValueShort = -1;
    if (data.Scripts.ByName(name) == null)
        data.Scripts.Add(new UndertaleScript { Name = data.Strings.MakeString(name), Code = root });
}

// The importer leaves the action fields blank, so copy the defaults from
// an existing Create event in the loading room.
var room = data.Rooms.ByName(RoomName);
var native = room.GameObjects[0].ObjectDefinition.Events[(int)EventType.Create][0].Actions[0];
foreach (var action in debugObject.Events.SelectMany(list => list).SelectMany(e => e.Actions))
    (action.LibID, action.ID, action.Kind, action.ExeType, action.Who, action.ActionName)
        = (native.LibID, native.ID, native.Kind, native.ExeType, native.Who, native.ActionName);

var instance = new UndertaleRoom.GameObject { InstanceID = data.GeneralInfo.LastObj++, ObjectDefinition = debugObject, ImageSpeed = 1 };
var layer = room.Layers.Single(l => l.LayerType == UndertaleRoom.LayerType.Instances);
room.GameObjects.Add(instance);
layer.InstancesData.Instances.Add(instance);

byte[] built = Write(data);

// Read back the output to check the actual file rather than the in-memory data.
UndertaleData check = Read(built);
var code = check.Code.Skip(before.Code).ToList();
int events = check.GameObjects[^1].Events.Sum(list => list.Count);
// Functions inside a script are stored as children of the script's code.
if (code.Count(c => c.ParentEntry == null) != files.Count + scriptFiles.Count || events != files.Count) return Fail("A GML file was not attached to an event.");
if (Gate.Problem(check, before.Code, ObjectName, calls) is string problem) return Fail(problem);

// The menu does not need Steam, DLL, file or network calls.
// Reject those calls in our added code so the menu cannot use them.
var functions = code.SelectMany(c => c.Instructions).Where(i => i.ValueFunction != null)
    .Select(i => i.ValueFunction.Name.Content).Where(f => !f.StartsWith(Gate.Prefix)).Distinct().Order(StringComparer.Ordinal).ToList();
var extensionFunctions = check.Extensions.SelectMany(e => e.Files).SelectMany(f => f.Functions).Select(f => f.Name.Content).ToHashSet();
var refused = functions.Where(f => extensionFunctions.Contains(f) || ForbiddenFunctions().IsMatch(f)).ToList();
if (refused.Count > 0) return Fail("The menu uses functions that are not allowed: " + string.Join(", ", refused));

// A typo in a GML function name can compile as a variable call and only fail
// in-game. Our menu does not need variable calls, so reject them.
if (code.SelectMany(c => c.Instructions).Any(i => i.Kind == UndertaleInstruction.Opcode.CallV))
    return Fail("The menu calls a function that does not exist.");

// Remove our additions from the test copy and compare it with the original.
// This checks that the build did not change existing code or assets.
before.Restore(check, RoomName);
if (!Write(check).AsSpan().SequenceEqual(source)) return Fail("Removing the menu did not restore the input.");

File.WriteAllBytes(args[3], built);
Console.WriteLine($"Added {ObjectName} with {files.Count} events, reversal verified.");
Console.WriteLine("Redirected: " + string.Join(", ", calls.Select(c => $"{c.Key} ({c.Value} calls)")));
Console.WriteLine("Functions used: " + string.Join(", ", functions));
return 0;

static int Fail(string reason)
{
    Console.Error.WriteLine(reason + " Nothing was written.");
    return 1;
}

static UndertaleData Read(byte[] bytes)
{
    using var stream = new MemoryStream(bytes, writable: false);
    return UndertaleIO.Read(stream, (warning, important) => throw new InvalidDataException(warning));
}

static byte[] Write(UndertaleData data)
{
    using var stream = new MemoryStream();
    UndertaleIO.Write(stream, data);
    return stream.ToArray();
}

partial class Program
{
    [GeneratedRegex("^(steam_|external_|file_|ini_|directory_|buffer_(async_)?(save|load)|game_(save|load)|screen_save|surface_save|sprite_save|ds_map_secure_|http_|network_|url_|execute_|script_execute|asset_get_index)")]
    private static partial Regex ForbiddenFunctions();
}

// The controller gate: which functions are redirected, and the checks for them.
static class Gate
{
    public const string Prefix = "gml_Script_mod_";
    public static readonly string[] Functions =
        ["gamepad_button_check", "gamepad_button_check_pressed", "gamepad_button_check_released", "gamepad_axis_value", "gamepad_hat_value"];
    public static string Wrapper(string function) => Prefix + function;

    // The table stores the name and its string index, so both must change.
    public static void Rename(UndertaleData d, UndertaleFunction entry, string name)
    {
        entry.Name = d.Strings.MakeString(name, out int id);
        entry.NameStringID = id;
    }

    // A script stores each function with: pushi.e <instance type>, pop.v.v [stacktop]self.<name>
    public static bool IsFunctionStore(IList<UndertaleInstruction> code, int i) =>
        code[i].Kind == UndertaleInstruction.Opcode.Pop && code[i - 1].Kind == UndertaleInstruction.Opcode.PushI
        && code[i - 1].ValueShort is -1 or -6 && code[i].ToString().StartsWith("pop.v.v [stacktop]self.mod_");

    // Check the built file. Returns null if the gate is complete.
    public static string? Problem(UndertaleData d, int gameCode, string menu, Dictionary<string, int> calls)
    {
        int Uses(IEnumerable<UndertaleCode> code, string f) => code.SelectMany(c => c.Instructions).Count(i => i.Kind == UndertaleInstruction.Opcode.Call && i.ValueFunction?.Name.Content == f);
        var game = d.Code.Take(gameCode).ToList();
        var ours = d.Code.Skip(gameCode).ToList();
        foreach (string f in Functions)
        {
            if (d.Scripts.ByName(Wrapper(f))?.Code?.Name.Content != Wrapper(f)) return $"There is no wrapper for {f}.";
            if (Uses(game, f) != 0 || Uses(game, Wrapper(f)) != calls[f]) return $"Not every game call to {f} was redirected.";
            // A wrapper that called itself would never return.
            if (Uses(ours, Wrapper(f)) != 0) return $"The mod calls its own wrapper for {f} instead of the original.";
            var body = Body(d.Code.ByName(Wrapper(f)));
            if (body.Count(i => i.ValueFunction?.Name.Content == f) != 1) return $"The wrapper for {f} does not call the original.";
        }
        foreach (var root in ours.Where(c => c.Name.Content.StartsWith("gml_GlobalScript_")))
            for (int i = 1; i < root.Instructions.Count; i++)
                if (IsFunctionStore(root.Instructions, i) && root.Instructions[i - 1].ValueShort != -1) return "A script function is not stored like the game's own.";
        return null;
    }

    // Child functions share their parent's instructions. Offsets are in bytes
    // and instruction addresses count 4-byte words.
    static IEnumerable<UndertaleInstruction> Body(UndertaleCode function)
    {
        var parent = function.ParentEntry;
        uint end = parent.ChildEntries.Select(c => c.Offset).Where(o => o > function.Offset).DefaultIfEmpty(parent.Length).Min();
        uint address = 0;
        foreach (var i in parent.Instructions)
        {
            if (address * 4 >= function.Offset && address * 4 < end) yield return i;
            address += i.CalculateInstructionSize();
        }
    }
}

// Remember the original resource counts so we can reverse the build for testing.
class Counts(UndertaleData d)
{
    public readonly int Code = d.Code.Count;
    readonly int objects = d.GameObjects.Count, strings = d.Strings.Count, variables = d.Variables.Count,
        functions = d.Functions.Count, locals = d.CodeLocals.Count,
        scripts = d.Scripts.Count, globalInit = d.GlobalInitScripts.Count;
    readonly uint lastObj = d.GeneralInfo.LastObj, vars1 = d.VarCount1, vars2 = d.VarCount2, maxLocals = d.MaxLocalVarCount;

    public void Restore(UndertaleData d, string roomName)
    {
        var room = d.Rooms.ByName(roomName);
        room.GameObjects.RemoveAt(room.GameObjects.Count - 1);
        var layer = room.Layers.Single(l => l.LayerType == UndertaleRoom.LayerType.Instances);
        layer.InstancesData.Instances.RemoveAt(layer.InstancesData.Instances.Count - 1);
        Trim(d.GameObjects, objects);
        Trim(d.Code, Code);
        Trim(d.CodeLocals, locals);
        Trim(d.Functions, functions);
        Trim(d.Scripts, scripts);
        Trim(d.GlobalInitScripts, globalInit);
        foreach (string name in Gate.Functions) Gate.Rename(d, d.Functions.ByName(Gate.Wrapper(name)), name);
        Trim(d.Variables, variables);
        Trim(d.Strings, strings);
        (d.GeneralInfo.LastObj, d.VarCount1, d.VarCount2, d.MaxLocalVarCount) = (lastObj, vars1, vars2, maxLocals);
    }

    static void Trim<T>(IList<T> list, int count)
    {
        while (list.Count > count) list.RemoveAt(list.Count - 1);
    }
}
