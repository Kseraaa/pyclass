# Lists

**list** เก็บข้อมูลหลายค่าไว้ใน variable เดียว เขียนในวงเล็บเหลี่ยม `[ ]` คั่นด้วย `,`

```python
fruits = ["มะม่วง", "กล้วย", "ส้ม"]
scores = [78, 92, 65, 88]
print(fruits)
print(len(scores))
```

## Accessing Elements (Indexing)

ใช้ index เริ่มจาก 0 เหมือนข้อความ และแก้ค่าได้

```python
fruits = ["มะม่วง", "กล้วย", "ส้ม"]
print(fruits[0])
print(fruits[-1])
fruits[1] = "ทุเรียน"
print(fruits)
```

## Add, Remove, Search

```python
nums = [3, 1, 4]
nums.append(1)       # เพิ่มท้ายลิสต์
nums.insert(0, 9)    # แทรกที่ตำแหน่ง 0
print(nums)
nums.remove(1)       # ลบค่า 1 ตัวแรกที่เจอ
print(nums)
last = nums.pop()    # ดึงตัวสุดท้ายออก
print(last, nums)
print(4 in nums)
```

## Common List Functions

```python
scores = [78, 92, 65, 88]
print(sum(scores))
print(max(scores), min(scores))
print(sum(scores) / len(scores))
print(sorted(scores))
print(sorted(scores, reverse=True))
```

## Looping Through a List

```python
scores = [78, 92, 65, 88]
for s in scores:
    if s >= 80:
        print(s, "ดีมาก")
    else:
        print(s, "ผ่าน")
```

ถ้าต้องการทั้งตำแหน่งและค่า ใช้ `enumerate()`

```python
names = ["ก้อง", "ข้าว", "คิม"]
for i, name in enumerate(names, start=1):
    print(i, name)
```

## Building a List from input

`split()` แยกข้อความเป็น list เช่น พิมพ์ `5 3 8` ในบรรทัดเดียว

```python
nums = input("ตัวเลขคั่นด้วยช่องว่าง: ").split()
nums = [int(x) for x in nums]
print("มากที่สุด:", max(nums))
```

`[int(x) for x in nums]` เรียกว่า **list comprehension** — สร้าง list ใหม่โดยแปลงทุกตัวเป็น `int`

## Try It

รับคะแนน 5 คน (บรรทัดละคน) เก็บใน list แล้วแสดงค่าเฉลี่ย และจำนวนคนที่ได้มากกว่าค่าเฉลี่ย

```python
scores = []
for i in range(5):
    scores.append(int(input(f"คนที่ {i + 1}: ")))
```
