# gpufit: which local AI models fit on your GPU

هل بيقدر كرت الشاشة عندك يشغّل موديل ذكاء اصطناعي محلي؟ هالأداة بتقرأ مخرجات `nvidia-smi` وبتقول لك أي حجم موديل بيدخل بالذاكرة.

A small Linux tool for people running a local AI model: read the output of `nvidia-smi`, see how much video memory is actually free, and check which model sizes fit at fp16, int8 and int4.

**[Try it in the browser](https://shakra000.github.io/shakra-linux-gpufit/)** — paste your `nvidia-smi` output, nothing is uploaded, no account, no key.

## Why

`nvidia-smi` tells you the total and used memory of each card, but not what that means. The question people actually have is "can I run a 7B model, or do I need int4, or is 13B hopeless on this card?". gpufit answers that with the arithmetic written down, so you can check it.

## Use it

```bash
python3 gpufit.py                    # runs nvidia-smi for you
python3 gpufit.py --file smi.txt     # reads a saved nvidia-smi output
python3 gpufit.py --total 12288 --used 512   # no GPU on this machine, just the numbers
```

Options: `--overhead GB` (default 1.5, see below), `--reserve GB` (memory to leave free, default 0).

Example output on a 12 GB card with 512 MiB already used:

```
GPU 0: NVIDIA GeForce RTX 3060  ·  12288 MiB total, 512 MiB used, 11.5 GB free

  model   fp16 (2 B/param)   int8 (1 B/param)   int4 (0.5 B/param)
  3B      7.5 GB  fits       4.5 GB  fits       3.0 GB  fits
  7B      15.5 GB  no        8.5 GB  fits       5.0 GB  fits
  13B     27.5 GB  no        14.5 GB  no        8.0 GB  fits
  70B     141.5 GB  no       71.5 GB  no       36.5 GB  no
```

## The arithmetic

- Weights: `params × bytes per parameter`. fp16 is 2 bytes, int8 is 1, int4 is 0.5.
- Overhead: a fixed allowance for the KV cache, the context window and the framework, `1.5 GB` by default. Raise it for long contexts or big batches, lower it for tiny ones.
- Free memory: `total - used` from `nvidia-smi`, minus `--reserve`.
- `fits` means the model needs at most 90% of free memory, `close` means it needs all of it, `no` means it does not fit.

## What this does not do

- It estimates **weights plus a fixed overhead**. Real memory use depends on context length, batch size, the runtime (llama.cpp, vLLM, Ollama), and how the model was quantized.
- It does not know about model quality: int4 fits more, and it is not the same model any more.
- It does not benchmark speed. A model that fits can still be painfully slow.
- It only reads numbers out of text. If the parsing looks wrong, the answer is wrong, so check the card line it printed first.

## Licence

MIT. Copyright (c) 2026 Majida Shakra.
